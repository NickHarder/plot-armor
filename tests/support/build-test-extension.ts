/**
 * Playwright's global setup: builds the extension into dist-test/ with the test signing key
 * (tests/fixtures/test-signing-public-key.json), so the golden pages can serve a download signed
 * with the test key. dist/, which becomes the zip, keeps the production key. Both builds get fixed
 * manifest keys, so their ids are known: the test Plot Armor answers the test image add-on, built
 * into dist-addon-test/, and the add-on asks the test Plot Armor.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const repositoryRoot = join(import.meta.dirname, "..", "..");

/** Returns the extension id fixed by one of the test manifest keys in tests/fixtures. */
export function testExtensionIdOf(extensionName: "plot-armor" | "image-addon"): string {
  const keyFile = JSON.parse(
    readFileSync(
      join(repositoryRoot, "tests", "fixtures", `test-manifest-key-${extensionName}.json`),
      "utf8",
    ),
  ) as { extensionId: string };
  return keyFile.extensionId;
}

/** Runs the builds for the test extension and the test image add-on, failing the run if either fails. */
export default function buildTestExtension(): void {
  const buildResult = spawnSync(
    process.execPath,
    [
      join(repositoryRoot, "scripts", "build_extension.ts"),
      "--out",
      "dist-test",
      "--signing-public-key",
      "tests/fixtures/test-signing-public-key.json",
      "--manifest-key",
      "tests/fixtures/test-manifest-key-plot-armor.json",
      "--companion-id",
      testExtensionIdOf("image-addon"),
    ],
    { cwd: repositoryRoot, stdio: "inherit" },
  );
  if (buildResult.status !== 0) throw new Error("the test build of the extension failed");
  const addonBuildResult = spawnSync(
    process.execPath,
    [
      join(repositoryRoot, "scripts", "build_addon.ts"),
      "--out",
      "dist-addon-test",
      "--manifest-key",
      "tests/fixtures/test-manifest-key-image-addon.json",
      "--plot-armor-id",
      testExtensionIdOf("plot-armor"),
      "--signing-public-key",
      "tests/fixtures/test-signing-public-key.json",
      "--with-encoder-page",
      "--allow-loopback-pictures",
    ],
    { cwd: repositoryRoot, stdio: "inherit" },
  );
  if (addonBuildResult.status !== 0) throw new Error("the test build of the image add-on failed");
}
