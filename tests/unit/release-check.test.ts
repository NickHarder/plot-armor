/**
 * The release check (docs/PLAN.md, Phase 9): RL-01, the manifest asks for exactly what the plan
 * names; RL-02, the package is reproducible and the check refuses a zip that is not the build;
 * RL-03, the listing draft justifies every permission and declares no data collected.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { checkRelease, packageExtension } from "../../scripts/package_extension.ts";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const manifestCase = loadEvalCase("RL-01");
const packageCase = loadEvalCase("RL-02");
const listingCase = loadEvalCase("RL-03");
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
  const buildDirectory = join(mkdtempSync(join(tmpdir(), "spoiler-guard-release-")), "dist");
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
    const strayDirectory = mkdtempSync(join(tmpdir(), "spoiler-guard-stray-"));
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

describe(`${listingCase.id}: ${listingCase.statement}`, () => {
  const listing = readFileSync(
    join(repositoryRoot, stringField(listingCase.input, "listing")),
    "utf8",
  );

  test("every permission the manifest asks for has a justification row", () => {
    const requested = [
      ...(manifest.permissions as string[]),
      ...(manifest.host_permissions as string[]),
    ].sort();
    expect(requested).toEqual(
      [...stringListField(listingCase.expect, "justified_permissions")].sort(),
    );
    for (const permission of requested) {
      expect(listing, permission).toMatch(
        new RegExp(`\\| \`${permission.replace(/[<>]/g, "\\$&")}\` \\|`),
      );
    }
  });

  test("the data disclosure says nothing is collected", () => {
    expect(listing).toContain(
      `Data collected: ${stringField(listingCase.expect, "data_collected")}`,
    );
  });
});
