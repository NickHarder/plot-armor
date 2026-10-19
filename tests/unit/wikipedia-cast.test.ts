/**
 * Wikipedia's cast lists (DQ-09): the character names of a film or show, read from the bulleted
 * "Actor as Character" lines of its article's cast section. Only the role between " as " and the
 * first description, note or reference is kept; the prose around the list, and every description,
 * is dropped (SEC-03). The wikitext below is written for these tests.
 */
import { describe, expect, test } from "vitest";
import { castCharactersOfWikitext } from "../../pipeline/wikipedia_cast.ts";

const filmArticle = `{{Short description|A test film}}
'''Test Film''' is a film.

== Plot ==
* Nora Vance as nobody, because plot lines are never read.

== Cast ==
<!-- Order per the credits -->
{{Cast listing|
* [[Ada Example]] as [[Nora Vance (character)|Nora Vance / The Lantern]]:<br />A courier who learns the truth.<ref name="a" />
* [[Ben Sample (actor)|Ben Sample]] as Tomas Reyes, Nora's brother
* Cy Placeholder as "Red" Callum Ashby<ref>{{cite web |title=x}}</ref>
* [[Dee Model]] as Ines Okafor (uncredited)
** Eli Junior as young Ines Okafor
** Dee Model also voices the narrator
* [[Fay Token]] as the kidnapper / Harlan Pike
* [[Gus Stub]] as himself
* [[Hal Mock]] as ''Marisol Quint'' – a pilot
* [[Ivo Sample]] as Dr. Ivo Brandt
** Jan Sample as Young Tomas Reyes
* [[Kit Sample]] as ACP Rana Dev IPS
* [[Lia Sample]] as Actress Lia Sample
* [[Mo Sample]] as Cameo appearance
* [[Nia Sample]] as King Ansel IV
* [[Oz Sample]] as Harlan's henchman
}}
Additionally, [[Ivy Trial]] appears as Prose Name in a cameo.

=== Casting ===
* [[Jo Draft]] as Casting Note, from the production section

== Production ==
* [[Kay Later]] as Production Name
`;

const showArticle = `== Cast and characters ==
=== Main ===
* [[Lou First]] as Mara Lindqvist (series 1–present), a detective{{efn|Credited as main.}}
=== Recurring ===
* [[Max Second]] as Oskar Brandt; a forensic analyst
== Episodes ==
* [[Ned Third]] as Episode Name
`;

describe("castCharactersOfWikitext", () => {
  test("reads each role of a film's cast list, without links, notes, nicknames, titles or descriptions", () => {
    expect(castCharactersOfWikitext(filmArticle)).toEqual([
      "Nora Vance",
      "The Lantern",
      "Tomas Reyes",
      "Callum Ashby",
      "Ines Okafor",
      "Harlan Pike",
      "Marisol Quint",
      "Ivo Brandt",
      "Rana Dev",
      "King Ansel IV",
    ]);
  });

  test("reads the subsections of a show's cast and characters section, and stops at the next section", () => {
    expect(castCharactersOfWikitext(showArticle)).toEqual(["Mara Lindqvist", "Oskar Brandt"]);
  });

  test("an article with no cast section has no names", () => {
    expect(castCharactersOfWikitext("== Plot ==\n* [[A]] as Someone Named\n")).toEqual([]);
    expect(castCharactersOfWikitext("")).toEqual([]);
  });
});
