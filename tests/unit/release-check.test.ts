/**
 * The release check (docs/PLAN.md, Phase 9): RL-01, the manifest asks for exactly what the plan
 * names; RL-02, the package is reproducible and the check refuses a zip that is not the build;
 * RL-03 and RL-08, the two listing drafts justify every permission and tick the data that is read;
 * RL-04, the slur filter's list ships only as hashes.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { checkRelease, packageExtension } from "../../scripts/package_extension.ts";
import {
  findSlurTerms,
  parseCommonWordList,
  parseSlurHashList,
  slurHashOf,
} from "../../src/packs/linters.ts";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const manifestCase = loadEvalCase("RL-01");
const packageCase = loadEvalCase("RL-02");
const listingCase = loadEvalCase("RL-03");
const addonListingCase = loadEvalCase("RL-08");
const manifest = JSON.parse(
  readFileSync(join(repositoryRoot, stringField(manifestCase.input, "manifest")), "utf8"),
) as Record<string, unknown>;

describe(`${manifestCase.id}: ${manifestCase.statement}`, () => {
  test("the permissions are exactly the plan's", () => {
    expect([...(manifest.permissions as string[])].sort()).toEqual(
      stringListField(manifestCase.expect, "permissions"),
    );
    expect(manifest.host_permissions).toEqual(
      stringListField(manifestCase.expect, "host_permissions"),
    );
  });

  test("nothing remote, nothing exposed to pages", () => {
    for (const forbiddenKey of stringListField(manifestCase.expect, "forbidden_keys")) {
      expect(manifest, forbiddenKey).not.toHaveProperty(forbiddenKey);
    }
  });

  test("the store's icon sizes are declared", () => {
    expect(Object.keys(manifest.icons as Record<string, string>).sort()).toEqual(
      [...stringListField(manifestCase.expect, "icon_sizes")].sort(),
    );
  });
});

describe(`${packageCase.id}: ${packageCase.statement}`, () => {
  const buildDirectory = join(mkdtempSync(join(tmpdir(), "plot-armor-release-")), "dist");
  execFileSync(
    "node",
    [join(repositoryRoot, "scripts/build_extension.ts"), "--out", buildDirectory],
    { cwd: repositoryRoot, stdio: "ignore" },
  );
  const releaseTag = stringField(packageCase.input, "release_tag");

  test("two packages of the same build are byte-identical, and the check accepts them", () => {
    const firstZip = join(tmpdir(), `first-${process.pid}.zip`);
    const secondZip = join(tmpdir(), `second-${process.pid}.zip`);
    const first = packageExtension(buildDirectory, firstZip);
    const second = packageExtension(buildDirectory, secondZip);
    expect(first.sha256 === second.sha256).toBe(packageCase.expect.identical_packages);
    expect(checkRelease(firstZip, buildDirectory, releaseTag)).toEqual([]);
  });

  test("a wrong tag, a stray file and a source map are each refused", () => {
    const zipPath = join(tmpdir(), `checked-${process.pid}.zip`);
    packageExtension(buildDirectory, zipPath);
    expect(checkRelease(zipPath, buildDirectory, "v9.9.9").length).toBeGreaterThan(0);
    const strayDirectory = mkdtempSync(join(tmpdir(), "plot-armor-stray-"));
    writeFileSync(join(strayDirectory, "notes.txt"), "a stray file");
    execFileSync("zip", ["-q", "-j", zipPath, join(strayDirectory, "notes.txt")]);
    expect(checkRelease(zipPath, buildDirectory, releaseTag).length).toBeGreaterThan(0);
    const mapZip = join(tmpdir(), `map-${process.pid}.zip`);
    packageExtension(buildDirectory, mapZip);
    writeFileSync(join(strayDirectory, "content.js.map"), "{}");
    execFileSync("zip", ["-q", "-j", mapZip, join(strayDirectory, "content.js.map")]);
    expect(checkRelease(mapZip, buildDirectory, releaseTag).length).toBeGreaterThan(0);
    expect(stringListField(packageCase.expect, "refused").length).toBe(3);
  });
});

describe.each([listingCase, addonListingCase])("$id: $statement", (oneListingCase) => {
  const listing = readFileSync(
    join(repositoryRoot, stringField(oneListingCase.input, "listing")),
    "utf8",
  );
  const listedManifest = JSON.parse(
    readFileSync(join(repositoryRoot, stringField(oneListingCase.input, "manifest")), "utf8"),
  ) as { permissions: string[]; host_permissions: string[]; description: string };

  test("every permission the manifest asks for has a justification row", () => {
    const requested = [...listedManifest.permissions, ...listedManifest.host_permissions].sort();
    expect(requested).toEqual(
      [...stringListField(oneListingCase.expect, "justified_permissions")].sort(),
    );
    for (const permission of requested) {
      expect(listing, permission).toMatch(
        new RegExp(`\\| \`${permission.replace(/[<>]/g, "\\$&")}\` \\|`),
      );
    }
  });

  test("the summary is the manifest's description, within the store's 132 characters", () => {
    expect(listing).toContain(listedManifest.description);
    expect(listedManifest.description.length).toBeLessThanOrEqual(132);
  });

  test("the data disclosure ticks what is read and says none of it is sent", () => {
    expect(listing).toContain(
      `Data types ticked: ${stringField(oneListingCase.expect, "data_types_ticked")} (`,
    );
    expect(listing.replace(/\s+/g, " ")).toContain("is sent to the developer or to anyone else");
  });
});

const slurListCase = loadEvalCase("RL-04");

describe(`${slurListCase.id}: ${slurListCase.statement}`, () => {
  const buildDirectory = join(mkdtempSync(join(tmpdir(), "plot-armor-slur-hashes-")), "dist");
  execFileSync(
    process.execPath,
    [join(repositoryRoot, "scripts/build_extension.ts"), "--out", buildDirectory],
    { stdio: "ignore" },
  );
  const listedSlurs = [
    ...parseCommonWordList(
      readFileSync(join(repositoryRoot, stringField(slurListCase.input, "slur_list")), "utf8"),
    ),
  ];
  const builtTextFiles = readdirSync(buildDirectory, { recursive: true, encoding: "utf8" }).filter(
    (relativePath) => /\.(js|html|css|json|txt)$/.test(relativePath),
  );

  test("the plain list is not shipped, and no built file holds a listed slur as a word", () => {
    expect(builtTextFiles.some((relativePath) => relativePath.endsWith("slur-words.txt"))).toBe(
      slurListCase.expect.plain_list_shipped,
    );
    const slurFindings = builtTextFiles.flatMap((relativePath) => {
      const fileText = readFileSync(join(buildDirectory, relativePath), "utf8").toLowerCase();
      return listedSlurs.filter((slur) =>
        new RegExp(`(^|[^\\p{L}])${slur}([^\\p{L}]|$)`, "u").test(fileText),
      );
    });
    // The count only: a failure names no slur in the test output.
    expect(slurFindings.length).toBe(numberField(slurListCase.expect, "slurs_found_in_build"));
  });

  test("one hash for each listed slur, and the import check refuses a pack holding one", () => {
    const shippedHashes = parseSlurHashList(
      readFileSync(join(buildDirectory, stringField(slurListCase.input, "hash_file")), "utf8"),
    );
    const listedHashes = new Set(listedSlurs.map((slur) => slurHashOf(slur)));
    expect(
      shippedHashes.size === listedHashes.size &&
        [...listedHashes].every((hash) => shippedHashes.has(hash)),
    ).toBe(slurListCase.expect.hashes_match_list);
    const firstSlur = listedSlurs[0] ?? "";
    expect(findSlurTerms([`Captain ${firstSlur}`, "Ottoline Varga"], shippedHashes)).toHaveLength(
      1,
    );
  });
});

const firefoxManifestCase = loadEvalCase("RL-05");

describe(`${firefoxManifestCase.id}: ${firefoxManifestCase.statement}`, () => {
  const buildRoot = mkdtempSync(join(tmpdir(), "plot-armor-firefox-"));
  const chromeDirectory = join(buildRoot, "chrome");
  const firefoxDirectory = join(buildRoot, "firefox");
  for (const [outDirectory, browserArguments] of [
    [chromeDirectory, []],
    [firefoxDirectory, ["--browser", stringField(firefoxManifestCase.input, "browser")]],
  ] as const) {
    execFileSync(
      process.execPath,
      [
        join(repositoryRoot, "scripts/build_extension.ts"),
        "--out",
        outDirectory,
        ...browserArguments,
      ],
      { stdio: "ignore" },
    );
  }
  const chromeManifest = JSON.parse(
    readFileSync(join(chromeDirectory, "manifest.json"), "utf8"),
  ) as Record<string, unknown>;
  const firefoxManifest = JSON.parse(
    readFileSync(join(firefoxDirectory, "manifest.json"), "utf8"),
  ) as Record<string, unknown> & {
    background: { scripts?: string[]; service_worker?: string };
    browser_specific_settings: {
      gecko: {
        id: string;
        strict_min_version: string;
        data_collection_permissions: { required: string[] };
      };
      gecko_android?: { strict_min_version: string };
    };
  };

  test("the same permissions, and every other key as Chrome's", () => {
    expect([...(firefoxManifest.permissions as string[])].sort()).toEqual(
      stringListField(firefoxManifestCase.expect, "permissions"),
    );
    expect(firefoxManifest.host_permissions).toEqual(
      stringListField(firefoxManifestCase.expect, "host_permissions"),
    );
    const { background: _chromeBackground, ...chromeRest } = chromeManifest;
    const {
      background: _firefoxBackground,
      browser_specific_settings: _gecko,
      ...firefoxRest
    } = firefoxManifest;
    expect(firefoxRest).toEqual(chromeRest);
  });

  test("a background script in place of the service worker, and the Gecko settings", () => {
    expect(firefoxManifest.background.scripts).toEqual(
      stringListField(firefoxManifestCase.expect, "background_scripts"),
    );
    expect(firefoxManifest.background.service_worker).toBeUndefined();
    const gecko = firefoxManifest.browser_specific_settings.gecko;
    expect(gecko.id).toBe(stringField(firefoxManifestCase.expect, "gecko_id"));
    expect(gecko.strict_min_version).toBe(
      stringField(firefoxManifestCase.expect, "strict_min_version"),
    );
    expect(gecko.data_collection_permissions.required).toEqual(
      stringListField(firefoxManifestCase.expect, "data_collection_required"),
    );
    expect(firefoxManifest.browser_specific_settings.gecko_android?.strict_min_version).toBe(
      stringField(firefoxManifestCase.expect, "android_strict_min_version"),
    );
  });

  test("the same files as the Chrome build", () => {
    const filesOf = (directory: string): string[] =>
      readdirSync(directory, { recursive: true, encoding: "utf8" }).sort();
    expect(
      JSON.stringify(filesOf(firefoxDirectory)) === JSON.stringify(filesOf(chromeDirectory)),
    ).toBe(firefoxManifestCase.expect.same_files_as_chrome);
  });
});
