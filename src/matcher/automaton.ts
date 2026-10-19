/**
 * One Aho-Corasick automaton over every active term (docs/ARCHITECTURE.md: a combined pattern took
 * 2.4 ms where one search per term took 92 ms, PERF-04). It finds every occurrence of every pattern
 * in one pass over the text.
 *
 * The automaton is built on every page load, in code the engine has not optimized yet, so its build
 * is part of the page's cost (PF-01, PERF-05). Everything lives in typed arrays sized by the
 * patterns' total length, with no array or map per pattern: each state keeps its children as a
 * short linked list (a name rarely branches), and the root, where most text falls back to, reads
 * its ASCII children from a plain table. The patterns ending at a state are a linked list in
 * pattern order, and each state links to the nearest shorter state that ends a pattern, instead of
 * copying lists of patterns. A step is written inline in the loops, not as a call per character.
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

/** Marks "no state" and "no pattern" in the typed arrays. */
const noState = -1;

/** Builds the automaton for the given patterns; an empty pattern is ignored. */
export function buildAutomaton(patterns: readonly string[]): Automaton {
  const patternCount = patterns.length;
  let totalCodeUnits = 0; // bounds the states: one per character of every pattern, and the root
  for (const pattern of patterns) totalCodeUnits += pattern.length;
  const stateCapacity = 1 + totalCodeUnits;
  const codePointOf = new Int32Array(stateCapacity);
  const firstChildOf = new Int32Array(stateCapacity).fill(noState);
  const nextSiblingOf = new Int32Array(stateCapacity).fill(noState);
  const rootAsciiChild = new Int32Array(128).fill(noState);
  // The patterns that end exactly at a state, as a linked list in pattern order.
  const firstPatternEndingAt = new Int32Array(stateCapacity).fill(noState);
  const lastPatternEndingAt = new Int32Array(stateCapacity).fill(noState);
  const nextPatternEndingSame = new Int32Array(patternCount).fill(noState);
  const patternLengths = new Int32Array(patternCount); // in characters, not UTF-16 code units
  let stateCount = 1; // the root is state 0

  for (let patternIndex = 0; patternIndex < patternCount; patternIndex += 1) {
    const pattern = patterns[patternIndex] ?? "";
    if (pattern.length === 0) continue;
    let currentState = 0; // walks down the trie, one character at a time
    let characterCount = 0; // the pattern's length in characters
    let codeUnitIndex = 0; // walks the pattern by UTF-16 code units
    while (codeUnitIndex < pattern.length) {
      const codePoint = pattern.codePointAt(codeUnitIndex) ?? 0;
      codeUnitIndex += codePoint > 0xffff ? 2 : 1;
      characterCount += 1;
      let child = noState; // the existing child on this character, if any
      if (currentState === 0 && codePoint < 128) {
        child = rootAsciiChild[codePoint] ?? noState;
      } else {
        child = firstChildOf[currentState] ?? noState;
        while (child !== noState && codePointOf[child] !== codePoint) {
          child = nextSiblingOf[child] ?? noState;
        }
      }
      if (child === noState) {
        child = stateCount;
        stateCount += 1;
        codePointOf[child] = codePoint;
        nextSiblingOf[child] = firstChildOf[currentState] ?? noState;
        firstChildOf[currentState] = child;
        if (currentState === 0 && codePoint < 128) rootAsciiChild[codePoint] = child;
      }
      currentState = child;
    }
    patternLengths[patternIndex] = characterCount;
    const lastEndingHere = lastPatternEndingAt[currentState] ?? noState;
    if (lastEndingHere === noState) {
      firstPatternEndingAt[currentState] = patternIndex;
    } else {
      nextPatternEndingSame[lastEndingHere] = patternIndex;
    }
    lastPatternEndingAt[currentState] = patternIndex;
  }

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
      let candidateFailure = noState; // the fallback's child on this character, if any
      for (;;) {
        if (fallback === 0 && codePoint < 128) {
          candidateFailure = rootAsciiChild[codePoint] ?? noState;
        } else {
          candidateFailure = firstChildOf[fallback] ?? noState;
          while (candidateFailure !== noState && codePointOf[candidateFailure] !== codePoint) {
            candidateFailure = nextSiblingOf[candidateFailure] ?? noState;
          }
        }
        if (candidateFailure !== noState || fallback === 0) break;
        fallback = failureOf[fallback] ?? 0;
      }
      const failure =
        candidateFailure === noState || candidateFailure === child ? 0 : candidateFailure;
      failureOf[child] = failure;
      outputLinkOf[child] =
        firstPatternEndingAt[failure] !== noState ? failure : (outputLinkOf[failure] ?? noState);
    }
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
        // One step: the child on this character, following failure links until one exists.
        for (;;) {
          let child = noState; // the current state's child on this character, if any
          if (currentState === 0 && codePoint < 128) {
            child = rootAsciiChild[codePoint] ?? noState;
          } else {
            child = firstChildOf[currentState] ?? noState;
            while (child !== noState && codePointOf[child] !== codePoint) {
              child = nextSiblingOf[child] ?? noState;
            }
          }
          if (child !== noState) {
            currentState = child;
            break;
          }
          if (currentState === 0) break;
          currentState = failureOf[currentState] ?? 0;
        }
        if (currentState !== 0) {
          // Every pattern ending here: those of this state, then along the output links.
          let outputState = // walks the output links
            firstPatternEndingAt[currentState] !== noState
              ? currentState
              : (outputLinkOf[currentState] ?? noState);
          while (outputState > 0) {
            for (
              let patternIndex = firstPatternEndingAt[outputState] ?? noState;
              patternIndex !== noState;
              patternIndex = nextPatternEndingSame[patternIndex] ?? noState
            ) {
              hits.push({
                patternIndex,
                startIndex: characterIndex + 1 - (patternLengths[patternIndex] ?? 0),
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
