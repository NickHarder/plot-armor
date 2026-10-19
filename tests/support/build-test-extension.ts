/**
 * Playwright's global setup: builds the extension into dist-test/ with the test signing key
 * (tests/fixtures/test-signing-public-key.json), so the golden pages can serve a download signed
 * with the test key. dist/, which becomes the zip, keeps the production key.
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const repositoryRoot = join(import.meta.dirname, "..", "..");

/** Runs the build for the test extension, failing the run if it fails. */
export default function buildTestExtension(): void {
  const buildResult = spawnSync(
    process.execPath,
    [
      join(repositoryRoot, "scripts", "build_extension.ts"),
      "--out",
      "dist-test",
      "--signing-public-key",
      "tests/fixtures/test-signing-public-key.json",
    ],
    { cwd: repositoryRoot, stdio: "inherit" },
  );
  if (buildResult.status !== 0) throw new Error("the test build of the extension failed");
}
