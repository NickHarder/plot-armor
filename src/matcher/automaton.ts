/**
 * One Aho-Corasick automaton over every active term (docs/ARCHITECTURE.md: a combined pattern took
 * 2.4 ms where one search per term took 92 ms, PERF-04). It finds every occurrence of every pattern
 * in one pass over the text.
 */

/** One occurrence of a pattern: which pattern, and where it starts and ends (exclusive). */
export interface PatternHit {
  readonly patternIndex: number;
  readonly startIndex: number;
  readonly endIndex: number;
}

/** One state of the automaton. */
interface AutomatonState {
  readonly transitions: Map<string, number>;
  failureState: number; // set once, while the failure links are built breadth first
  readonly outputPatternIndexes: number[];
}

/** A built automaton that can search a text. */
export interface Automaton {
  search(text: string): PatternHit[];
}

/** Returns a new state with no transitions. */
function createState(): AutomatonState {
  return { transitions: new Map(), failureState: 0, outputPatternIndexes: [] };
}

/** Builds the automaton for the given patterns; an empty pattern is ignored. */
export function buildAutomaton(patterns: readonly string[]): Automaton {
  const rootState = createState();
  const states: AutomatonState[] = [rootState];
  patterns.forEach((pattern, patternIndex) => {
    if (pattern.length === 0) return;
    let currentStateIndex = 0; // walks down the trie, one character at a time
    for (const patternCharacter of pattern) {
      const currentState = states[currentStateIndex] ?? rootState;
      const existingNextState = currentState.transitions.get(patternCharacter);
      if (existingNextState === undefined) {
        states.push(createState());
        currentState.transitions.set(patternCharacter, states.length - 1);
        currentStateIndex = states.length - 1;
      } else {
        currentStateIndex = existingNextState;
      }
    }
    states[currentStateIndex]?.outputPatternIndexes.push(patternIndex);
  });

  const breadthFirstQueue: number[] = [...rootState.transitions.values()];
  for (let queueIndex = 0; queueIndex < breadthFirstQueue.length; queueIndex += 1) {
    const stateIndex = breadthFirstQueue[queueIndex] ?? 0;
    const state = states[stateIndex] ?? rootState;
    for (const [transitionCharacter, nextStateIndex] of state.transitions) {
      breadthFirstQueue.push(nextStateIndex);
      const nextState = states[nextStateIndex] ?? rootState;
      let fallbackStateIndex = state.failureState; // follows failure links until one can continue
      while (
        fallbackStateIndex !== 0 &&
        !states[fallbackStateIndex]?.transitions.has(transitionCharacter)
      ) {
        fallbackStateIndex = states[fallbackStateIndex]?.failureState ?? 0;
      }
      const candidateFailure =
        states[fallbackStateIndex]?.transitions.get(transitionCharacter) ?? 0;
      nextState.failureState = candidateFailure === nextStateIndex ? 0 : candidateFailure;
      nextState.outputPatternIndexes.push(
        ...(states[nextState.failureState]?.outputPatternIndexes ?? []),
      );
    }
  }

  const patternLengths = patterns.map((pattern) => [...pattern].length);
  return {
    search(text: string): PatternHit[] {
      const hits: PatternHit[] = [];
      let currentStateIndex = 0; // the automaton's state after each character of the text
      const textCharacters = [...text];
      textCharacters.forEach((textCharacter, characterIndex) => {
        while (
          currentStateIndex !== 0 &&
          !states[currentStateIndex]?.transitions.has(textCharacter)
        ) {
          currentStateIndex = states[currentStateIndex]?.failureState ?? 0;
        }
        currentStateIndex = states[currentStateIndex]?.transitions.get(textCharacter) ?? 0;
        for (const patternIndex of states[currentStateIndex]?.outputPatternIndexes ?? []) {
          const patternLength = patternLengths[patternIndex] ?? 0;
          hits.push({
            patternIndex,
            startIndex: characterIndex + 1 - patternLength,
            endIndex: characterIndex + 1,
          });
        }
      });
      return hits;
    },
  };
}
