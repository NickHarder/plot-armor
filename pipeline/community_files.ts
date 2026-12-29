/**
 * Safe file reader for untrusted directories from the community packs repository (PA-2): refuses
 * symlinks and non-regular files via lstatSync(), verifies realpathSync() containment inside the
 * folder's resolved path, and enforces largestPackFileBytes (256 KiB) before reading any bytes.
 */
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";
import { largestPackFileBytes } from "../src/packs/pack-files.ts";

/** One JSON file safely read from an untrusted community folder. */
export interface SafeJsonFile {
  readonly fileName: string;
  readonly text: string;
}

/** The safely read JSON files and a refusal line for every unsafe or oversized entry. */
export interface SafeJsonDirectoryRead {
  readonly files: readonly SafeJsonFile[];
  readonly refusals: readonly string[];
}

/**
 * Reads regular .json files inside directory, refusing symlinks, non-regular files, path escapes
 * outside directory, and files larger than maxFileBytes before calling readFileSync().
 */
export function readSafeJsonFiles(
  directory: string | undefined,
  maxFileBytes: number = largestPackFileBytes,
): SafeJsonDirectoryRead {
  if (directory === undefined || !existsSync(directory)) {
    return { files: [], refusals: [] };
  }
  const directoryStats = lstatSync(directory);
  if (directoryStats.isSymbolicLink() || !directoryStats.isDirectory()) {
    return {
      files: [],
      refusals: [`${directory}: must be a regular directory, not a symlink`],
    };
  }
  const resolvedDirectory = realpathSync(directory);
  const resolvedPrefix = resolvedDirectory.endsWith(sep)
    ? resolvedDirectory
    : `${resolvedDirectory}${sep}`;
  const files: SafeJsonFile[] = [];
  const refusals: string[] = [];
  for (const fileName of readdirSync(directory).sort()) {
    const entryPath = join(directory, fileName);
    const entryStats = lstatSync(entryPath);
    if (entryStats.isSymbolicLink()) {
      refusals.push(`${fileName}: symlinks are not allowed`);
      continue;
    }
    if (!fileName.endsWith(".json")) continue;
    if (!entryStats.isFile()) {
      refusals.push(`${fileName}: must be a regular file`);
      continue;
    }
    const resolvedEntryPath = realpathSync(entryPath);
    const expectedEntryPath = join(resolvedDirectory, fileName);
    if (!resolvedEntryPath.startsWith(resolvedPrefix) || resolvedEntryPath !== expectedEntryPath) {
      refusals.push(`${fileName}: resolves outside its folder`);
      continue;
    }
    if (entryStats.size > maxFileBytes) {
      refusals.push(`${fileName}: file size exceeds ${maxFileBytes} bytes (256 KiB)`);
      continue;
    }
    files.push({ fileName, text: readFileSync(resolvedEntryPath, "utf8") });
  }
  return { files, refusals };
}
