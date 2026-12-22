/**
 * The popup's round trips: a removal can be undone whole (UI-13); a title with no pack is blurred
 * by its own words, by keyboard, and those words can be removed (UI-14); and the popup says how the
 * open page stands and always has something to block (UI-15).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";
import {
  addPacksThroughPopup,
  downloadDailyFile,
  type ExtensionSession,
  launchExtensionSession,
  settingsAddress,
} from "../support/extension-session.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const undoCase = loadEvalCase("UI-13");
const ownWordsCase = loadEvalCase("UI-14");
const pageStatusCase = loadEvalCase("UI-15");

/** Opens the popup as a page of its own. */
async function openPopup(session: ExtensionSession): Promise<Page> {
  const popupPage = await session.context.newPage();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  return popupPage;
}

/** Reads the person's choices from storage: all that a removal touches. */
async function storedChoices(popupPage: Page): Promise<Record<string, unknown>> {
  return popupPage.evaluate(() =>
    chrome.storage.local.get([
      "sg.blockList",
      "sg.strictPacks",
      "sg.blockExpiry",
      "sg.watchedThrough",
      "sg.importedPacks",
      "sg.personalTerms",
    ]),
  );
}

test(`${undoCase.id}: ${undoCase.statement}`, async () => {
  const session = await launchExtensionSession();
  const removedPack = stringField(undoCase.input, "removed_pack");
  const ownWords = stringField(undoCase.input, "own_words");
  await downloadDailyFile(
    session,
    readFileSync(join(repositoryRoot, stringField(undoCase.input, "daily_bundle")), "utf8"),
  );
  const popupPage = await openPopup(session);
  await popupPage.click(`#trending-add-${removedPack}`);
  await expect(popupPage.locator(`#remove-${removedPack}`)).toBeVisible();
  // The rest of what a title can carry, as the options and an import store it.
  await popupPage.evaluate(
    async ({ packId, otherPackId, words, importedPackId }) => {
      await chrome.storage.local.set({
        "sg.blockList": [packId, otherPackId, importedPackId],
        "sg.strictPacks": [packId],
        "sg.blockExpiry": { [packId]: { kind: "until-watched" } },
        "sg.watchedThrough": { [packId]: "S1E2" },
        "sg.personalTerms": [words],
        "sg.importedPacks": [
          {
            id: importedPackId,
            title: "A Friend's Show",
            aliases: [],
            triggers: ["A Friend's Show"],
            strong: [],
            weak: [],
            require_context_for: [],
            exclude_phrases: [],
          },
        ],
      });
    },
    {
      packId: removedPack,
      otherPackId: stringField(undoCase.input, "other_pack"),
      words: ownWords,
      importedPackId: (undoCase.input.imported_pack as { id: string }).id,
    },
  );
  await expect(popupPage.locator("#own-terms")).toContainText(ownWords);
  const importedPackId = (undoCase.input.imported_pack as { id: string }).id;
  const removeButtons = [
    popupPage.locator(`#remove-${removedPack}`),
    popupPage.locator(`#remove-${importedPackId}`),
    popupPage.locator("#own-terms button"),
  ];
  for (const removeButton of removeButtons) {
    const choicesBefore = await storedChoices(popupPage);
    await removeButton.click();
    await expect(popupPage.locator("#undo-text")).toContainText(
      stringField(undoCase.expect, "notice"),
    );
    await expect(removeButton).toHaveCount(0);
    await expect(popupPage.locator("#undo-remove")).toBeFocused();
    await popupPage.keyboard.press("Enter");
    await expect(removeButton).toBeVisible();
    await expect(popupPage.locator("#undo-remove")).toBeHidden();
    expect(await storedChoices(popupPage)).toEqual(choicesBefore);
  }
  await session.context.close();
});

test(`${ownWordsCase.id}: ${ownWordsCase.statement}`, async () => {
  const session = await launchExtensionSession();
  const words = stringField(ownWordsCase.input, "title_without_a_pack");
  const pageHtml = readFileSync(
    join(repositoryRoot, stringField(ownWordsCase.input, "page")),
    "utf8",
  );
  await session.context.route("https://forum.plot-armor.test/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: pageHtml }),
  );
  const popupPage = await openPopup(session);
  await popupPage.focus("#pack-entry");
  await popupPage.keyboard.type(stringField(ownWordsCase.input, "title_with_a_pack"));
  await popupPage.keyboard.press("Enter");
  await expect(popupPage.locator("#remove-game-of-thrones")).toBeVisible();
  await expect(popupPage.locator("#pack-entry")).toHaveValue("");

  for (const refusedWords of stringListField(ownWordsCase.input, "refused_words")) {
    await popupPage.fill("#pack-entry", refusedWords);
    if (refusedWords.trim() === "") {
      await expect(popupPage.locator("#blur-words")).toBeHidden();
      continue;
    }
    await popupPage.click("#blur-words");
    await expect(popupPage.locator("#pack-resolution")).toContainText(
      stringField(ownWordsCase.expect, "refusal"),
    );
  }

  await popupPage.fill("#pack-entry", "");
  await popupPage.focus("#pack-entry");
  await popupPage.keyboard.type(words);
  await popupPage.keyboard.press("Enter");
  await expect(popupPage.locator("#own-terms li")).toHaveCount(0);
  await expect(popupPage.locator("#blur-words")).toBeFocused();
  await popupPage.keyboard.press("Enter");
  await expect(popupPage.locator("#own-terms")).toContainText(words);

  const forumPage = await session.context.newPage();
  await forumPage.goto("https://forum.plot-armor.test/thread.html");
  await expect(forumPage.locator(".sg-blur", { hasText: words }).first()).toBeVisible();

  const settingsPage = await session.context.newPage();
  await settingsPage.goto(settingsAddress(session));
  await settingsPage.locator("#personal-terms button").click();
  await expect(settingsPage.locator("#personal-terms li")).toHaveCount(0);
  await expect(popupPage.locator("#own-terms li")).toHaveCount(0);
  await expect(forumPage.locator(".sg-blur", { hasText: words })).toHaveCount(0);
  await session.context.close();
});

test(`${pageStatusCase.id}: ${pageStatusCase.statement}`, async () => {
  const session = await launchExtensionSession();
  const protectedAddress = stringField(pageStatusCase.input, "protected_address");
  const pageHtml = readFileSync(
    join(repositoryRoot, stringField(pageStatusCase.input, "page")),
    "utf8",
  );
  for (const address of [
    protectedAddress,
    stringField(pageStatusCase.input, "never_read_address"),
  ]) {
    await session.context.route(`${new URL(address).origin}/**`, (route) =>
      route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: pageHtml }),
    );
  }
  const firstPopup = await openPopup(session);
  for (const offeredTitle of stringListField(
    pageStatusCase.expect,
    "offered_before_the_daily_file",
  )) {
    await expect(firstPopup.locator("#trending")).toContainText(offeredTitle);
  }
  await expect(firstPopup.locator("#nothing-blocked")).toBeVisible();
  await firstPopup.close();
  await addPacksThroughPopup(session, [
    { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
  ]);

  const sitePage = await session.context.newPage();
  await sitePage.goto(protectedAddress);
  await expect(sitePage.locator(".sg-blur").first()).toBeVisible();
  const popupPage = await session.context.newPage();
  await sitePage.bringToFront();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  const blurredCount = await sitePage.locator(".sg-blur").count();
  await expect(popupPage.locator("#page-status")).toHaveText(
    `${blurredCount} spoilers are blurred on this page.`,
  );
  await popupPage.evaluate(() => chrome.storage.local.set({ "sg.sitesOnly": true }));
  await expect(popupPage.locator("#pause-status")).toContainText("Sites-only is on");
  await expect(popupPage.locator("#site-row")).toBeHidden();

  await sitePage.goto(stringField(pageStatusCase.input, "never_read_address"));
  await sitePage.bringToFront();
  await popupPage.reload();
  await expect(popupPage.locator("#pause-status")).toContainText("never runs on banks");
  await expect(popupPage.locator("#site-row")).toBeHidden();
  await session.context.close();
});
