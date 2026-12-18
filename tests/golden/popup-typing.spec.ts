/**
 * UI-10, a regression: the popup redrew its blocked list on every storage change, so a number being
 * typed in a "watched up to" box vanished whenever the worker wrote or a page counted a blur.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";
import {
  downloadDailyFile,
  launchExtensionSession,
  openPackOptions,
} from "../support/extension-session.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const typingCase = loadEvalCase("UI-10");

test(`${typingCase.id}: ${typingCase.statement}`, async () => {
  const session = await launchExtensionSession();
  await downloadDailyFile(
    session,
    readFileSync(join(repositoryRoot, stringField(typingCase.input, "daily_bundle")), "utf8"),
  );
  const packId = stringField(typingCase.input, "blocked_pack");
  const popupPage = await session.context.newPage();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  await popupPage.click(`#trending-add-${packId}`);
  await popupPage.waitForFunction(
    async (blockedPackId) =>
      JSON.stringify(await chrome.storage.local.get("sg.activeTermSet")).includes(blockedPackId),
    packId,
  );
  await openPackOptions(popupPage, packId);
  await popupPage
    .locator(`#watched-season-${packId}`)
    .fill(stringField(typingCase.input, "typed_season"));
  for (const storageKey of stringListField(typingCase.input, "unrelated_writes")) {
    await popupPage.evaluate(async (key) => {
      const stored = await chrome.storage.local.get(key);
      const value = stored[key];
      // The same value written again under a fresh object is still a change event.
      await chrome.storage.local.set({
        [key]:
          key === "sg.weeklyCounts"
            ? { weekStart: "2026-10-19", blurred: 3, revealed: 1, notASpoiler: 0 }
            : JSON.parse(JSON.stringify(value)),
      });
    }, storageKey);
  }
  await popupPage.waitForTimeout(300);
  const seasonValue = await popupPage.locator(`#watched-season-${packId}`).inputValue();
  await session.context.close();
  expect(seasonValue).toBe(stringField(typingCase.expect, "season_box_after_writes"));
});
