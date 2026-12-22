/**
 * Packages the built extension for the Chrome Web Store, and checks a package before it is
 * uploaded (docs/PLAN.md, Phase 9; RL-02). The zip is reproducible: its files are sorted, their
 * times fixed and extra attributes left out, so packaging the same build twice gives the same
 * bytes, and the SHA-256 that CI prints identifies the zip it tested. The check refuses a zip whose
 * manifest version is not the release tag's, or whose files are not exactly the build's.
 *
 *     node scripts/package_extension.ts --dist dist --out plot-armor.zip
 *     node scripts/package_extension.ts --dist dist --out plot-armor.zip --tag v0.1.0
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, rmSync, statSync, utimesSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

/** The fixed time every packaged file carries: 2026-01-01T00:00:00Z. */
const fixedFileTime = new Date("2026-01-01T00:00:00Z");

/** The largest file a package may hold: the image add-on's picture model is about 89 MB. */
const largestFileBytes = 256 * 1024 * 1024;

/** What packaging produced. */
export interface PackageResult {
  readonly sha256: string;
  readonly files: readonly string[];
}

/** Returns every file under a directory, as sorted paths relative to it. */
function filesUnder(directory: string): string[] {
  const walk = (current: string): string[] =>
    readdirSync(current).flatMap((entry) => {
      const entryPath = join(current, entry);
      return statSync(entryPath).isDirectory() ? walk(entryPath) : [relative(directory, entryPath)];
    });
  return walk(directory).sort();
}

/** Returns a file's SHA-256 as hex. */
function sha256Of(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Zips a build into one reproducible file and returns its SHA-256 and files. */
export function packageExtension(buildDirectory: string, zipPath: string): PackageResult {
  const absoluteZipPath = resolve(zipPath);
  const files = filesUnder(buildDirectory);
  for (const file of files) utimesSync(join(buildDirectory, file), fixedFileTime, fixedFileTime);
  rmSync(absoluteZipPath, { force: true });
  execFileSync("zip", ["-q", "-X", "-D", absoluteZipPath, ...files], {
    cwd: buildDirectory,
    env: { ...process.env, TZ: "UTC" },
  });
  return { sha256: sha256Of(readFileSync(absoluteZipPath)), files };
}

/** Returns every problem with a package; an empty list means it may be uploaded. */
export function checkRelease(
  zipPath: string,
  buildDirectory: string,
  releaseTag: string,
): string[] {
  const zipFiles = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf8" })
    .split("\n")
    .filter((line) => line.length > 0)
    .sort();
  const buildFiles = filesUnder(buildDirectory);
  const problems: string[] = [];
  const strayFiles = zipFiles.filter((file) => !buildFiles.includes(file));
  const missingFiles = buildFiles.filter((file) => !zipFiles.includes(file));
  if (strayFiles.length > 0)
    problems.push(`files that are not the build's: ${strayFiles.join(", ")}`);
  if (missingFiles.length > 0) problems.push(`build files missing: ${missingFiles.join(", ")}`);
  if (zipFiles.some((file) => file.endsWith(".map"))) problems.push("a source map is packaged");
  for (const file of zipFiles.filter((name) => buildFiles.includes(name))) {
    const packagedBytes = execFileSync("unzip", ["-p", zipPath, file], {
      maxBuffer: largestFileBytes,
    });
    if (sha256Of(packagedBytes) !== sha256Of(readFileSync(join(buildDirectory, file)))) {
      problems.push(`${file} differs from the build`);
    }
  }
  if (zipFiles.includes("manifest.json")) {
    const packagedManifest = JSON.parse(
      execFileSync("unzip", ["-p", zipPath, "manifest.json"], { encoding: "utf8" }),
    ) as { version?: string };
    if (`v${packagedManifest.version}` !== releaseTag) {
      problems.push(
        `the manifest's version ${packagedManifest.version} is not the tag ${releaseTag}`,
      );
    }
  } else {
    problems.push("no manifest.json in the package");
  }
  return problems;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values: options } = parseArgs({
    options: {
      dist: { type: "string", default: "dist" },
      out: { type: "string", default: "plot-armor.zip" },
      tag: { type: "string" },
    },
  });
  const result = packageExtension(options.dist, options.out);
  console.log(`package: ${options.out}, ${result.files.length} files, sha256 ${result.sha256}`);
  if (options.tag !== undefined) {
    const problems = checkRelease(options.out, options.dist, options.tag);
    if (problems.length > 0) {
      console.error(`release check refused ${options.out}:\n${problems.join("\n")}`);
      process.exit(1);
    }
    console.log(`release check: ${options.out} is the build of ${options.tag}`);
  }
}
