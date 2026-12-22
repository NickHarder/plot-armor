/**
 * The image add-on's door into Plot Armor (docs/ARCHITECTURE.md, "The image add-on"). Plot Armor
 * Images is a separate extension that reads the text inside pictures; it matches that text with
 * Plot Armor's own matcher, so it asks Plot Armor for the active term set and the pause. Only an
 * extension whose id is compiled in may ask (trust boundary TB-09): any other extension that sends
 * a message gets no answer, so the block list is never handed to an extension the person did not
 * install as the add-on.
 */
import {
  type ActiveTermSet,
  emptyActiveTermSet,
  isActiveTermSet,
} from "../packs/active-term-set.ts";
import { activeTermSetStorageKey, sitesOnlyStorageKey } from "../storage/keys.ts";
import {
  type PauseState,
  pausedEverywhereStorageKey,
  pausedSitesStorageKey,
  pauseStateFrom,
} from "../storage/pause.ts";

/** What the add-on sends to ask for the terms: this exact object, nothing more. */
export interface ActiveTermsRequest {
  readonly kind: "plot-armor/active-terms";
}

/** What Plot Armor answers: the merged terms and what is paused. */
export interface ActiveTermsAnswer {
  readonly kind: "plot-armor/active-terms-answer";
  readonly activeTermSet: ActiveTermSet;
  readonly pauseState: PauseState;
  /** Whether Plot Armor works only on the adapter sites; missing from versions before 0.2.0. */
  readonly sitesOnly?: boolean;
}

/** Returns whether a message is exactly the add-on's request for the terms. */
export function isActiveTermsRequest(message: unknown): message is ActiveTermsRequest {
  if (typeof message !== "object" || message === null) return false;
  const messageKeys = Object.keys(message);
  return (
    messageKeys.length === 1 &&
    messageKeys[0] === "kind" &&
    (message as { kind: unknown }).kind === "plot-armor/active-terms"
  );
}

/** Returns whether an answer from Plot Armor has the shape the add-on reads. */
export function isActiveTermsAnswer(message: unknown): message is ActiveTermsAnswer {
  if (typeof message !== "object" || message === null) return false;
  const answer = message as Partial<Record<keyof ActiveTermsAnswer, unknown>>;
  const pauseState = answer.pauseState as Partial<Record<keyof PauseState, unknown>> | undefined;
  return (
    answer.kind === "plot-armor/active-terms-answer" &&
    isActiveTermSet(answer.activeTermSet) &&
    (answer.sitesOnly === undefined || typeof answer.sitesOnly === "boolean") &&
    typeof pauseState === "object" &&
    pauseState !== null &&
    typeof pauseState.pausedEverywhere === "boolean" &&
    Array.isArray(pauseState.pausedSites) &&
    pauseState.pausedSites.every((pausedSite) => typeof pausedSite === "string")
  );
}

/** Returns whether a sender may ask: its id is one of the add-on's ids compiled into this build. */
export function isCompanionSender(
  senderExtensionId: string | undefined,
  companionExtensionIds: readonly string[],
): boolean {
  return senderExtensionId !== undefined && companionExtensionIds.includes(senderExtensionId);
}

/** Reads the active term set and the pause from storage, as the answer to the add-on. */
export async function readActiveTermsAnswer(): Promise<ActiveTermsAnswer> {
  const storedItems = await chrome.storage.local.get([
    activeTermSetStorageKey,
    pausedEverywhereStorageKey,
    pausedSitesStorageKey,
    sitesOnlyStorageKey,
  ]);
  const storedTermSet: unknown = storedItems[activeTermSetStorageKey];
  return {
    kind: "plot-armor/active-terms-answer",
    activeTermSet: isActiveTermSet(storedTermSet) ? storedTermSet : emptyActiveTermSet,
    pauseState: pauseStateFrom(storedItems),
    sitesOnly: storedItems[sitesOnlyStorageKey] === true,
  };
}
