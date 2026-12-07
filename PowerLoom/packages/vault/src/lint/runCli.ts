import { parseArgs } from "node:util";
import type { LintedFile } from "../models/LintedFile";
import type { LintRun } from "../models/LintRun";
import { checkFiles } from "./checkFiles";
import { checkStaged } from "./checkStaged";
import { formatIssue } from "./formatIssue";

const USAGE = "Usage: vault-lint check <file…> [--json] | vault-lint staged <vaultRoot> [--json]";
const NO_NEW_ERRORS = 0;
const NEW_ERRORS = 1;
const USAGE_PROBLEM = 2;

// Returns the exit code. An unexpected failure counts as a usage problem: exit 1 only ever means new errors.
export async function runCli(args: string[], print: (text: string) => void, printProblem: (text: string) => void): Promise<number> {
  try {
    const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { json: { type: "boolean" } } });
    const run = await runCommand(positionals);

    if ("problem" in run) {
      printProblem(run.problem);

      return USAGE_PROBLEM;
    }

    report(run.files, values.json === true, print);

    return hasErrors(run.files) ? NEW_ERRORS : NO_NEW_ERRORS;
  } catch (error) {
    printProblem(error instanceof Error ? error.message : String(error));

    return USAGE_PROBLEM;
  }
}

async function runCommand([command, ...targets]: string[]): Promise<LintRun> {
  if (command === "check" && targets.length > 0) {
    return checkFiles(targets);
  }

  if (command === "staged" && targets.length === 1) {
    return checkStaged(targets[0]);
  }

  return { problem: USAGE };
}

function report(files: LintedFile[], asJson: boolean, print: (text: string) => void): void {
  if (asJson) {
    print(JSON.stringify({ files }));

    return;
  }

  files.flatMap((file) => file.issues.map((issue) => `${file.path}: ${formatIssue(issue)}`)).forEach((line) => print(line));
}

function hasErrors(files: LintedFile[]): boolean {
  return files.some((file) => file.issues.some((issue) => issue.severity === "error"));
}
