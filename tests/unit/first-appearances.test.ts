/**
 * Drafting the curated packs' first appearances (PK-12): from TVmaze's guest credits and Fandom's
 * "first seen" episode, the later of the two when both exist, so a draft errs toward blurring.
 */
import { expect, test } from "vitest";
import { firstSeenTitleOf, proposeFirstAppearances } from "../../pipeline/first_appearances.ts";
import { loadEvalCase, stringListField } from "../support/eval-cases.ts";

const draftCase = loadEvalCase("PK-12");

test(`${draftCase.id}: ${draftCase.statement}`, () => {
  const episodes = draftCase.input.episodes as { season: number; number: number; name: string }[];
  const guestEpisodes = Object.entries(draftCase.input.guest_first as Record<string, string>).map(
    ([character, episode]) => {
      const [, season, number] = /^S(\d+)E(\d+)$/.exec(episode) ?? [];
      return { season: Number(season), number: Number(number), character };
    },
  );
  const draft = proposeFirstAppearances(
    stringListField(draftCase.input, "terms"),
    episodes.map((episode) => ({
      ...episode,
      guest_characters: guestEpisodes
        .filter((guest) => guest.season === episode.season && guest.number === episode.number)
        .map((guest) => guest.character),
    })),
    draftCase.input.fandom_first_titles as Record<string, string | null>,
  );
  expect(draft.proposed).toEqual(draftCase.expect.proposed);
  expect(draft.unplaced).toEqual(stringListField(draftCase.expect, "unplaced"));
});

test("the first-seen title is read from a link, a quoted link, or an episode template", () => {
  expect(firstSeenTitleOf('| First       = "[[Winter Is Coming]]"')).toBe("Winter Is Coming");
  expect(firstSeenTitleOf("|First Appearance = {{ep|Pilot}}")).toBe("Pilot");
  expect(firstSeenTitleOf("| first = [[Lord Snow|Lord Snow (episode)]]")).toBe("Lord Snow");
  expect(firstSeenTitleOf("|BCS First Appearance = {{ep|Breaking Bad}}")).toBeNull();
  expect(firstSeenTitleOf("|Name = Walter White")).toBeNull();
});

test("a Fandom title maps by episode code, without its qualifier, or by its qualifier", () => {
  const episodes = [
    { season: 1, number: 1, name: "Pilot", guest_characters: [] },
    { season: 1, number: 4, name: "King of the Narrow Sea", guest_characters: [] },
    { season: 2, number: 11, name: "Bad Day", guest_characters: [] },
  ];
  const draft = proposeFirstAppearances(
    ["Jesse", "Gus", "Helaena", "Tony", "Carmela", "Aegon", "Code Too Far"],
    episodes,
    {
      Jesse: "1x1",
      Gus: "2x11",
      Helaena: "King of the Narrow Sea (episode)",
      Tony: "The Sopranos (Pilot)",
      Carmela: "The Sopranos",
      Aegon: "The Hedge Knight",
      "Code Too Far": "9x9",
    },
  );
  expect(draft.proposed).toEqual({ Jesse: "S1E1", Gus: "S2E11", Helaena: "S1E4", Tony: "S1E1" });
  expect(draft.unplaced).toEqual(["Carmela", "Aegon", "Code Too Far"]);
});
