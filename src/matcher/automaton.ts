/**
 * One Aho-Corasick automaton over every active term (docs/ARCHITECTURE.md: a combined pattern took
 * 2.4 ms where one search per term took 92 ms, PERF-04). It finds every occurrence of every pattern
 * in one pass over the text.
 *
 * The automaton is built on every page load, so its build is part of the page's cost (PF-01). The
 * states live in typed arrays sized by the patterns' total length: each state keeps its children as
 * a short linked list (a name rarely branches), and the root, where most text falls back to, reads
 * its ASCII children from a plain table. Each state links to the nearest shorter state that ends a
 * pattern, instead of copying lists of patterns.
 */

/** One occurrence of a pattern: which pattern, and where it starts and ends (exclusive). */
export interface PatternHit {
  readonly patternIndex: number;
  readonly startIndex: number;
  readonly endIndex: number;
}

/** A built automaton that can search a text. */
export interface Automaton {
  search(text: string): PatternHit[];
}

/** Marks "no state" in the typed arrays. */
const noState = -1;

/** Returns a text's code points, reading code units directly (a callback per character is slow). */
function codePointsOf(text: string): number[] {
  const codePoints: number[] = [];
  let codeUnitIndex = 0; // walks the text by UTF-16 code units
  while (codeUnitIndex < text.length) {
    const codePoint = text.codePointAt(codeUnitIndex) ?? 0;
    codePoints.push(codePoint);
    codeUnitIndex += codePoint > 0xffff ? 2 : 1;
  }
  return codePoints;
}

/** Builds the automaton for the given patterns; an empty pattern is ignored. */
export function buildAutomaton(patterns: readonly string[]): Automaton {
  const patternCodePoints = patterns.map(codePointsOf);
  const patternLengths = patternCodePoints.map((codePoints) => codePoints.length);
  const stateCapacity = 1 + patternLengths.reduce((total, length) => total + length, 0);
  const codePointOf = new Int32Array(stateCapacity);
  const firstChildOf = new Int32Array(stateCapacity).fill(noState);
  const nextSiblingOf = new Int32Array(stateCapacity).fill(noState);
  const rootAsciiChild = new Int32Array(128).fill(noState);
  const patternsEndingAt = new Map<number, number[]>(); // state -> patterns that end exactly there
  let stateCount = 1; // the root is state 0

  /** Returns the child of a state on a character, or noState. */
  function childOf(state: number, codePoint: number): number {
    if (state === 0 && codePoint < 128) return rootAsciiChild[codePoint] ?? noState;
    let child = firstChildOf[state] ?? noState; // walks the state's children
    while (child !== noState && codePointOf[child] !== codePoint) {
      child = nextSiblingOf[child] ?? noState;
    }
    return child;
  }

  patternCodePoints.forEach((codePoints, patternIndex) => {
    if (codePoints.length === 0) return;
    let currentState = 0; // walks down the trie, one character at a time
    for (const codePoint of codePoints) {
      const existingChild = childOf(currentState, codePoint);
      if (existingChild !== noState) {
        currentState = existingChild;
        continue;
      }
      const newState = stateCount;
      stateCount += 1;
      codePointOf[newState] = codePoint;
      nextSiblingOf[newState] = firstChildOf[currentState] ?? noState;
      firstChildOf[currentState] = newState;
      if (currentState === 0 && codePoint < 128) rootAsciiChild[codePoint] = newState;
      currentState = newState;
    }
    const endingHere = patternsEndingAt.get(currentState);
    if (endingHere === undefined) {
      patternsEndingAt.set(currentState, [patternIndex]);
    } else {
      endingHere.push(patternIndex);
    }
  });

  // Failure and output links, breadth first, so a state's links are built after its parent's.
  const failureOf = new Int32Array(stateCount);
  const outputLinkOf = new Int32Array(stateCount).fill(noState);
  const breadthFirstQueue = new Int32Array(stateCount);
  let queueEnd = 0; // states queued so far
  for (
    let child = firstChildOf[0] ?? noState;
    child !== noState;
    child = nextSiblingOf[child] ?? noState
  ) {
    breadthFirstQueue[queueEnd] = child;
    queueEnd += 1;
  }
  for (let queueIndex = 0; queueIndex < queueEnd; queueIndex += 1) {
    const state = breadthFirstQueue[queueIndex] ?? 0;
    for (
      let child = firstChildOf[state] ?? noState;
      child !== noState;
      child = nextSiblingOf[child] ?? noState
    ) {
      breadthFirstQueue[queueEnd] = child;
      queueEnd += 1;
      const codePoint = codePointOf[child] ?? 0;
      let fallback = failureOf[state] ?? 0; // follows failure links until one can continue
      while (fallback !== 0 && childOf(fallback, codePoint) === noState) {
        fallback = failureOf[fallback] ?? 0;
      }
      const candidateFailure = childOf(fallback, codePoint);
      const failure =
        candidateFailure === noState || candidateFailure === child ? 0 : candidateFailure;
      failureOf[child] = failure;
      outputLinkOf[child] = patternsEndingAt.has(failure)
        ? failure
        : (outputLinkOf[failure] ?? noState);
    }
  }

  /** Returns the state after reading one character in a state, following failure links. */
  function step(state: number, codePoint: number): number {
    let fallingState = state; // follows failure links until a child exists or the root
    while (fallingState !== 0) {
      const child = childOf(fallingState, codePoint);
      if (child !== noState) return child;
      fallingState = failureOf[fallingState] ?? 0;
    }
    const rootChild = childOf(0, codePoint);
    return rootChild === noState ? 0 : rootChild;
  }

  return {
    search(text: string): PatternHit[] {
      const hits: PatternHit[] = [];
      let currentState = 0; // the longest pattern prefix that ends at the current character
      let characterIndex = 0; // counts characters, not UTF-16 code units, as the patterns do
      let codeUnitIndex = 0; // walks the text by UTF-16 code units
      while (codeUnitIndex < text.length) {
        const codeUnit = text.charCodeAt(codeUnitIndex);
        const codePoint =
          codeUnit >= 0xd800 && codeUnit <= 0xdbff
            ? (text.codePointAt(codeUnitIndex) ?? codeUnit)
            : codeUnit;
        codeUnitIndex += codePoint > 0xffff ? 2 : 1;
        currentState = step(currentState, codePoint);
        if (currentState !== 0) {
          // Every pattern ending here: those of this state, then along the output links.
          let outputState = patternsEndingAt.has(currentState) // walks the output links
            ? currentState
            : (outputLinkOf[currentState] ?? noState);
          while (outputState > 0) {
            for (const patternIndex of patternsEndingAt.get(outputState) ?? []) {
              const patternLength = patternLengths[patternIndex] ?? 0;
              hits.push({
                patternIndex,
                startIndex: characterIndex + 1 - patternLength,
                endIndex: characterIndex + 1,
              });
            }
            outputState = outputLinkOf[outputState] ?? noState;
          }
        }
        characterIndex += 1;
      }
      return hits;
    },
  };
}
