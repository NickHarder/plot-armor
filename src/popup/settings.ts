/**
 * The settings page (the extension's options page): what the popup kept out so it stays one short
 * screen. The person's own terms; teams whose scores are hidden until the game is marked watched
 * (src/matcher/scores.ts); packs shared as files, the person's own terms exported and a friend's
 * file checked and imported (UC9, src/packs/pack-files.ts); the sites Plot Armor is turned off on
 * (src/storage/pause.ts); the week's counts, the protected-watch count and the "Not a spoiler"
 * rules, which it can delete; sync; and sites-only mode (DV-03). Everything stays in
 * chrome.storage.local, and every text is written with textContent (trust boundary TB-06).
 */

import { siteAdapters } from "../adapters/site-adapter.ts";
import { scorePackOf } from "../packs/active-term-set.ts";
import { availablePacksFrom } from "../packs/available-packs.ts";
import { lintPack } from "../packs/linters.ts";
import type { Pack } from "../packs/pack.ts";
import {
  checkPackFile,
  importedPackLimit,
  largestPackFileBytes,
  packFileText,
  personalPackData,
} from "../packs/pack-files.ts";
import { PackValidationError, validatePack } from "../packs/validate.ts";
import { isAllowRuleList } from "../storage/allow-rules.ts";
import {
  allowRulesStorageKey,
  blockListFrom,
  blockListStorageKey,
  checkInsStorageKey,
  importedPacksStorageKey,
  keptPacksStorageKey,
  personalTermsStorageKey,
  scoreTeamsStorageKey,
  sitesOnlyStorageKey,
  stringListFrom,
  trendingStorageKey,
  weeklyCountsStorageKey,
} from "../storage/keys.ts";
import { pausedSitesStorageKey, pauseStateFrom } from "../storage/pause.ts";
import { syncEnabledStorageKey } from "../storage/sync.ts";
import { isWeeklyCounts } from "../storage/weekly-counts.ts";
import { addOwnTerm, ownTermProblem, removeOwnTerm } from "./own-terms.ts";
import {
  actionButton,
  addPackToBlockList,
  downloadPackFile,
  isCheckInList,
  loadWordLists,
  requiredElement,
} from "./shared.ts";

const personalTermInput = requiredElement<HTMLInputElement>("personal-term");
const personalTermsList = requiredElement<HTMLUListElement>("personal-terms");
const personalTermForm = requiredElement<HTMLFormElement>("personal-term-form");
const personalTermResultOutput = requiredElement<HTMLParagraphElement>("personal-term-result");
const scoreTeamForm = requiredElement<HTMLFormElement>("score-team-form");
const scoreTeamResultOutput = requiredElement<HTMLParagraphElement>("score-team-result");
const scoreTeamInput = requiredElement<HTMLInputElement>("score-team");
const scoreTeamsList = requiredElement<HTMLUListElement>("score-teams");
const personalPackTitleInput = requiredElement<HTMLInputElement>("personal-pack-title");
const exportPersonalTermsButton = requiredElement<HTMLButtonElement>("export-personal-terms");
const importPackInput = requiredElement<HTMLInputElement>("import-pack");
const importResultOutput = requiredElement<HTMLParagraphElement>("import-result");
const pausedSitesList = requiredElement<HTMLUListElement>("paused-sites");
const protectedWatchesOutput = requiredElement<HTMLParagraphElement>("protected-watches");
const weeklyPanelOutput = requiredElement<HTMLParagraphElement>("weekly-panel");
const allowRuleCountOutput = requiredElement<HTMLSpanElement>("allow-rule-count");
const deleteAllowRulesButton = requiredElement<HTMLButtonElement>("delete-allow-rules");
const syncEnabledCheckbox = requiredElement<HTMLInputElement>("sync-enabled");
const sitesOnlyCheckbox = requiredElement<HTMLInputElement>("sites-only");
const adapterSitesOutput = requiredElement<HTMLSpanElement>("adapter-sites");

/** The names people know the adapter sites by. */
const adapterSiteNames: Readonly<Record<string, string>> = { youtube: "YouTube", reddit: "Reddit" };

let availablePacks: readonly Pack[] = []; // bundled, downloaded, kept and imported packs
let latestRenderNumber = 0; // counts renders, so only the newest read is drawn

/** Shows everything the page reads from storage; a read a newer one has overtaken draws nothing. */
async function showStoredState(): Promise<void> {
  latestRenderNumber += 1;
  const renderNumber = latestRenderNumber;
  const storedItems = await chrome.storage.local.get([
    personalTermsStorageKey,
    scoreTeamsStorageKey,
    checkInsStorageKey,
    weeklyCountsStorageKey,
    allowRulesStorageKey,
    trendingStorageKey,
    keptPacksStorageKey,
    importedPacksStorageKey,
    sitesOnlyStorageKey,
    syncEnabledStorageKey,
    pausedSitesStorageKey,
  ]);
  if (renderNumber !== latestRenderNumber) return;
  availablePacks = availablePacksFrom(
    storedItems[trendingStorageKey],
    storedItems[keptPacksStorageKey],
    storedItems[importedPacksStorageKey],
  );
  sitesOnlyCheckbox.checked = storedItems[sitesOnlyStorageKey] === true;
  syncEnabledCheckbox.checked = storedItems[syncEnabledStorageKey] === true;
  personalTermsList.replaceChildren(
    ...stringListFrom(storedItems, personalTermsStorageKey).map((personalTerm) => {
      const listItem = document.createElement("li");
      listItem.textContent = `${personalTerm} `;
      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.textContent = "Remove";
      removeButton.setAttribute("aria-label", `Remove ${personalTerm}`);
      removeButton.addEventListener("click", () => {
        void removeOwnTerm(personalTerm);
        personalTermInput.focus();
      });
      listItem.append(removeButton);
      return listItem;
    }),
  );
  scoreTeamsList.replaceChildren(
    ...stringListFrom(storedItems, scoreTeamsStorageKey).map((team) => {
      const listItem = document.createElement("li");
      listItem.textContent = `${team} `;
      listItem.append(
        actionButton(
          `score-watched-${scorePackOf(team).packId.replace(/^scores-/, "")}`,
          "I watched the game",
          () => {
            void removeScoreTeam(team);
          },
        ),
      );
      return listItem;
    }),
  );
  const pausedSites = pauseStateFrom(storedItems).pausedSites;
  pausedSitesList.replaceChildren(
    ...(pausedSites.length === 0
      ? [noneItem()]
      : pausedSites.map((pausedSite) => {
          const listItem = document.createElement("li");
          listItem.textContent = `${pausedSite} `;
          listItem.append(
            actionButton(`resume-site-${pausedSite}`, "Turn on", () => {
              void resumeSite(pausedSite);
            }),
          );
          return listItem;
        })),
  );
  const storedCheckIns: unknown = storedItems[checkInsStorageKey];
  const protectedWatchCount = isCheckInList(storedCheckIns)
    ? storedCheckIns.filter((checkIn) => !checkIn.spoiled).length
    : 0;
  protectedWatchesOutput.textContent = `Protected watches: ${protectedWatchCount}`;
  const storedCounts: unknown = storedItems[weeklyCountsStorageKey];
  weeklyPanelOutput.textContent = isWeeklyCounts(storedCounts)
    ? `This week: ${storedCounts.blurred} blurred, ${storedCounts.revealed} revealed, ${storedCounts.notASpoiler} marked not a spoiler.`
    : "Nothing yet this week.";
  const storedRules: unknown = storedItems[allowRulesStorageKey];
  const ruleCount = isAllowRuleList(storedRules) ? storedRules.length : 0;
  allowRuleCountOutput.textContent = `${ruleCount} "Not a spoiler" rule${ruleCount === 1 ? "" : "s"}`;
  deleteAllowRulesButton.hidden = ruleCount === 0;
}

/** Returns the line an empty list shows. */
function noneItem(): HTMLLIElement {
  const listItem = document.createElement("li");
  listItem.className = "note";
  listItem.textContent = "None.";
  return listItem;
}

/** Turns Plot Armor back on for a site. */
async function resumeSite(pausedSite: string): Promise<void> {
  const storedItems = await chrome.storage.local.get(pausedSitesStorageKey);
  await chrome.storage.local.set({
    [pausedSitesStorageKey]: pauseStateFrom(storedItems).pausedSites.filter(
      (storedSite) => storedSite !== pausedSite,
    ),
  });
}

/** Adds the typed personal term, once; it blurs alone, whatever word it is. */
async function addPersonalTerm(): Promise<void> {
  const problem = ownTermProblem(personalTermInput.value);
  personalTermResultOutput.textContent = problem ?? "";
  if (problem !== undefined) return;
  await addOwnTerm(personalTermInput.value);
  personalTermInput.value = "";
}

/** Hides a team's scores, once. */
async function addScoreTeam(): Promise<void> {
  const team = scoreTeamInput.value.trim();
  const problem = ownTermProblem(team);
  scoreTeamResultOutput.textContent = problem ?? "";
  if (problem !== undefined) return;
  const storedItems = await chrome.storage.local.get(scoreTeamsStorageKey);
  const scoreTeams = stringListFrom(storedItems, scoreTeamsStorageKey);
  if (!scoreTeams.some((hiddenTeam) => hiddenTeam.toLowerCase() === team.toLowerCase())) {
    await chrome.storage.local.set({ [scoreTeamsStorageKey]: [...scoreTeams, team] });
  }
  scoreTeamInput.value = "";
}

/** Shows a team's scores again: the person watched the game. */
async function removeScoreTeam(team: string): Promise<void> {
  const storedItems = await chrome.storage.local.get(scoreTeamsStorageKey);
  await chrome.storage.local.set({
    [scoreTeamsStorageKey]: stringListFrom(storedItems, scoreTeamsStorageKey).filter(
      (hiddenTeam) => hiddenTeam !== team,
    ),
  });
}

/** Exports the person's own terms as a pack under the typed title, once it would pass the import. */
async function exportPersonalTerms(): Promise<void> {
  const storedItems = await chrome.storage.local.get(personalTermsStorageKey);
  const personalTerms = stringListFrom(storedItems, personalTermsStorageKey);
  if (personalTerms.length === 0) {
    importResultOutput.textContent = "Add some of your own words first.";
    return;
  }
  let pack: Pack; // the exported pack; assigned inside the try, since validation can throw
  try {
    pack = validatePack(personalPackData(personalPackTitleInput.value, personalTerms));
  } catch (error) {
    importResultOutput.textContent =
      error instanceof PackValidationError && error.message.startsWith("id")
        ? "Give the pack a title with letters or digits."
        : "Not exported: a term or the title is too long or holds markup.";
    return;
  }
  if (availablePacks.some((knownPack) => knownPack.id === pack.id)) {
    importResultOutput.textContent = `"${pack.title}" is a pack you can already block; choose another title.`;
    return;
  }
  const lintProblems = lintPack(pack, await loadWordLists());
  if (lintProblems.length > 0) {
    importResultOutput.textContent = `Not exported, a friend's import would refuse it: ${lintProblems.slice(0, 3).join("; ")}`;
    return;
  }
  downloadPackFile(`${pack.id}.json`, packFileText(pack));
  importResultOutput.textContent = `Exported ${pack.title} · ${pack.strong.length} terms.`;
}

/** Checks the chosen file and, when it passes, keeps the pack and blocks it. */
async function importPackFile(): Promise<void> {
  const chosenFile = importPackInput.files?.[0];
  importPackInput.value = "";
  if (chosenFile === undefined) return;
  if (chosenFile.size > largestPackFileBytes) {
    importResultOutput.textContent =
      "Not imported: the file is larger than a pack can be (256 KB).";
    return;
  }
  const check = checkPackFile(await chosenFile.text(), await loadWordLists(), availablePacks);
  if (check.outcome === "refused") {
    importResultOutput.textContent = `Not imported: ${check.problems.slice(0, 3).join("; ")}`;
    return;
  }
  if (check.outcome === "already-available") {
    const knownPack = availablePacks.find((candidate) => candidate.id === check.packId);
    await addPackToBlockList(check.packId);
    importResultOutput.textContent = `You already have ${knownPack?.title ?? check.packId}; your copy is now blocked.`;
    return;
  }
  const storedItems = await chrome.storage.local.get([
    blockListStorageKey,
    importedPacksStorageKey,
  ]);
  const storedImportedPacks: unknown = storedItems[importedPacksStorageKey];
  const otherImportedPacks = (Array.isArray(storedImportedPacks) ? storedImportedPacks : []).filter(
    (packData: unknown) => (packData as { id?: unknown } | null)?.id !== check.pack.id,
  );
  const blockedPackIds = blockListFrom(storedItems);
  // One write, so the service worker reads the pack and the block list together.
  await chrome.storage.local.set({
    [importedPacksStorageKey]: [...otherImportedPacks, check.packData].slice(-importedPackLimit),
    [blockListStorageKey]: blockedPackIds.includes(check.pack.id)
      ? blockedPackIds
      : [...blockedPackIds, check.pack.id],
  });
  importResultOutput.textContent = `Imported ${check.pack.title} · ${check.pack.strong.length + check.pack.weak.length} terms; it is now blocked.`;
}

adapterSitesOutput.textContent = siteAdapters
  .map((adapter) => adapterSiteNames[adapter.siteName] ?? adapter.siteName)
  .join(" and ");
syncEnabledCheckbox.addEventListener("change", () => {
  void chrome.storage.local.set({ [syncEnabledStorageKey]: syncEnabledCheckbox.checked });
});
sitesOnlyCheckbox.addEventListener("change", () => {
  void chrome.storage.local.set({ [sitesOnlyStorageKey]: sitesOnlyCheckbox.checked });
});
personalTermForm.addEventListener("submit", (submitEvent) => {
  submitEvent.preventDefault();
  void addPersonalTerm();
});
scoreTeamForm.addEventListener("submit", (submitEvent) => {
  submitEvent.preventDefault();
  void addScoreTeam();
});
exportPersonalTermsButton.addEventListener("click", () => {
  void exportPersonalTerms();
});
importPackInput.addEventListener("change", () => {
  void importPackFile();
});
deleteAllowRulesButton.addEventListener("click", () => {
  void chrome.storage.local.remove(allowRulesStorageKey);
});
chrome.storage.onChanged.addListener((_changes, areaName) => {
  if (areaName === "local") void showStoredState();
});
void showStoredState();
