/**
 * Reads the eval cases under `evals/cases/`, so each test takes its input and its expectation from
 * the one place they are written (docs/guides/evals.md). A case with a field this loader does not
 * know is refused: a misspelt field must not switch a check off quietly.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

/** The directory that holds one subdirectory of cases per category. */
const evalCasesDirectory = join(import.meta.dirname, "..", "..", "evals", "cases");

/** Every field a case may carry; the guide's schema table names the same set. */
const knownCaseFields: ReadonlySet<string> = new Set([
  "id",
  "category",
  "type",
  "tier",
  "difficulty",
  "phase",
  "runner",
  "statement",
  "failure_mode",
  "input",
  "expect",
  "history",
  "guards",
  "metrics",
]);

/** The fields every case must carry. */
const requiredCaseFields: readonly string[] = [
  "id",
  "category",
  "type",
  "tier",
  "difficulty",
  "phase",
  "runner",
  "statement",
  "failure_mode",
  "input",
  "expect",
  "guards",
  "metrics",
];

/** One eval case as a test reads it: its input and expectation stay loosely typed until used. */
export interface EvalCase {
  readonly id: string;
  readonly tier: "core" | "scenario";
  readonly statement: string;
  readonly input: Readonly<Record<string, unknown>>;
  readonly expect: Readonly<Record<string, unknown>>;
}

/** Thrown when a case file breaks the schema, so the test fails before it asserts anything. */
export class EvalCaseError extends Error {
  override readonly name = "EvalCaseError";
}

/** Returns whether a parsed YAML value is a plain mapping. */
function isPlainMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Returns the path of the case file named `<caseId>.yaml`, searching every category. */
function findEvalCaseFile(caseId: string): string {
  const caseFileName = `${caseId}.yaml`;
  const matchingPaths = readdirSync(evalCasesDirectory, { withFileTypes: true })
    .filter((categoryEntry) => categoryEntry.isDirectory())
    .map((categoryEntry) => join(evalCasesDirectory, categoryEntry.name))
    .flatMap((categoryPath) =>
      readdirSync(categoryPath)
        .filter((fileName) => fileName === caseFileName)
        .map((fileName) => join(categoryPath, fileName)),
    );
  const firstMatchingPath = matchingPaths[0];
  if (matchingPaths.length !== 1 || firstMatchingPath === undefined) {
    throw new EvalCaseError(
      `expected one file named ${caseFileName}, found ${matchingPaths.length}`,
    );
  }
  return firstMatchingPath;
}

/** Loads one case by its id, refusing an unknown or missing field. */
export function loadEvalCase(caseId: string): EvalCase {
  const caseFilePath = findEvalCaseFile(caseId);
  const parsedCase: unknown = parse(readFileSync(caseFilePath, "utf8"));
  if (!isPlainMapping(parsedCase)) {
    throw new EvalCaseError(`${caseFilePath} is not a mapping`);
  }
  const unknownFields = Object.keys(parsedCase).filter((field) => !knownCaseFields.has(field));
  if (unknownFields.length > 0) {
    throw new EvalCaseError(`${caseFilePath} has unknown fields: ${unknownFields.join(", ")}`);
  }
  const missingFields = requiredCaseFields.filter((field) => !(field in parsedCase));
  if (missingFields.length > 0) {
    throw new EvalCaseError(`${caseFilePath} is missing fields: ${missingFields.join(", ")}`);
  }
  const caseTier = parsedCase.tier;
  const caseInput = parsedCase.input;
  const caseExpect = parsedCase.expect;
  if (parsedCase.id !== caseId || (caseTier !== "core" && caseTier !== "scenario")) {
    throw new EvalCaseError(`${caseFilePath} has a wrong id or tier`);
  }
  if (!isPlainMapping(caseInput) || !isPlainMapping(caseExpect)) {
    throw new EvalCaseError(`${caseFilePath} needs mappings for input and expect`);
  }
  return {
    id: caseId,
    tier: caseTier,
    statement: String(parsedCase.statement),
    input: caseInput,
    expect: caseExpect,
  };
}

/** Returns a case field as a list of strings, failing the test when it is anything else. */
export function stringListField(fields: Readonly<Record<string, unknown>>, name: string): string[] {
  const value = fields[name];
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new EvalCaseError(`field ${name} must be a list of strings`);
  }
  return value;
}

/** Returns a case field as a string, failing the test when it is anything else. */
export function stringField(fields: Readonly<Record<string, unknown>>, name: string): string {
  const value = fields[name];
  if (typeof value !== "string") {
    throw new EvalCaseError(`field ${name} must be a string`);
  }
  return value;
}

/** Returns a case field as a number, failing the test when it is anything else. */
export function numberField(fields: Readonly<Record<string, unknown>>, name: string): number {
  const value = fields[name];
  if (typeof value !== "number") {
    throw new EvalCaseError(`field ${name} must be a number`);
  }
  return value;
}
