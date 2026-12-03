import { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { TestCase } from "../models/TestCase";
import type { TestCaseFile } from "../models/TestCaseFile";
import type { TestCaseQuery } from "../models/TestCaseQuery";
import type { TestCaseStatus } from "../models/TestCaseStatus";
import type { TestSuiteRead } from "../models/TestSuiteRead";
import { matchingTestCases } from "../testSuite/testCaseFilter";
import { renderTestCasesFull } from "../testSuite/renderTestCases";
import { testSuiteFeatures } from "../testSuite/testSuiteFeatures";
import { testSuiteOfDescription } from "../testSuite/taskInput";
import { testCaseFilesOf } from "./testCaseFiles";
import { vaultInput } from "./inputs";

type StatusChoice = "open" | "active" | "draft" | "retired" | "all";

type ReadTestSuiteInput = {
  vault?: string;
  repos?: string[];
  features?: string[];
  status?: StatusChoice;
  lastResult?: TestCaseQuery["lastResult"];
  ids?: string[];
  search?: string;
};

const STATUSES: Record<StatusChoice, TestCaseStatus[] | undefined> = {
  open: ["Active", "Draft"],
  active: ["Active"],
  draft: ["Draft"],
  retired: ["Retired"],
  all: undefined,
};

const filterInputs = {
  features: z.array(z.string().trim().min(1)).optional().describe("Only these features (slugs, the files of the repo's test cases)"),
  status: z.enum(["open", "active", "draft", "retired", "all"]).default("open").describe("open (default): Active and Draft; or one status, or all"),
  lastResult: z.enum(["pass", "fail", "blocked", "not_run", "never"]).optional().describe("Only cases whose last result is this; never: not run yet"),
  ids: z.array(z.string().trim().regex(/^(CASE-)?\d+$/i, "CASE-nnn or the number")).optional().describe("Only these cases, e.g. CASE-014"),
  search: z.string().trim().min(1).optional().describe("Words the title, criterion, source or feature must contain"),
};

// Before testing a feature, read its saved cases. A run's agent names neither the vault nor the repos: it reads the vault whose docs its run reads and
// the repos of its task's suite input, then the repos the run opened.
export const readTestSuiteAction: Action<ReadTestSuiteInput, TestSuiteRead> = {
  name: "testSuite.read",
  effect: "read",
  description: "Read the vault's saved test cases for repos (test-cases/<repo folder>/<feature>.md, ids CASE-nnn per repo): the repo's features with their counts, and the cases (title, criterion, source, steps, data, expected, status Draft/Active/Retired, origin, last result, version) of the features and filters asked for, Active and Draft by default. The feature notes listed per feature are the criteria the cases are checked against. Cite a case as <repo folder>/CASE-nnn. Read them before testing a feature, so cases are reused and not copied. Changes nothing.",
  input: z.object({
    vault: vaultInput,
    repos: z.array(z.string().trim().min(1)).default([]).describe("The repos (list_repos names)"),
    ...filterInputs,
  }),
  inRun: {
    description: "Read the saved test cases for the repo of this run's test-suite input (and the other repos the run opened): the repo's features with their counts, and the cases of the features and filters asked for, Active and Draft by default, each with its status, last result and version (a change of a case sends the version as basedOn). The feature notes of a feature are its criteria. Read them before you plan, so existing cases are reused and not copied.",
    input: z.object(filterInputs),
  },
  async run(context, input) {
    const vault = input.vault ?? context.sessionVault;

    if (!vault) {
      return { ok: false, error: "Name the vault." };
    }

    const files = await testCaseFilesOf(context, vault, reposOf(context, input), input.features);

    return files.ok ? { ok: true, value: answerOf(context, files.value.files, input) } : files;
  },
};

// The run's own suite repo first, then the repos it opened; a person or chat names its repos.
function reposOf(context: ActionContext, input: ReadTestSuiteInput): string[] {
  if (!context.callingRun) {
    return input.repos ?? [];
  }

  const suite = testSuiteOfDescription(context.callingRun.task.body ?? "");

  return [...new Set([...(suite ? [suite.repo] : []), ...context.callingRun.openedRepos()])];
}

function answerOf(context: ActionContext, files: TestCaseFile[], input: ReadTestSuiteInput): TestSuiteRead {
  const matching = files.map((file) => ({ ...file, cases: matchingTestCases(file.cases, queryOf(input)) }));
  const read: TestSuiteRead = { paths: files.map((file) => file.path), features: testSuiteFeatures(files), cases: matching.flatMap((file) => file.cases.map(withoutText)) };

  return context.callingRun ? { ...read, text: textOf(matching) } : read;
}

function queryOf(input: ReadTestSuiteInput): TestCaseQuery {
  return { statuses: STATUSES[input.status ?? "open"], lastResult: input.lastResult, ids: input.ids, search: input.search };
}

function withoutText({ text: _text, ...testCase }: TestCase): Omit<TestCase, "text"> {
  return testCase;
}

function textOf(files: TestCaseFile[]): string {
  return renderTestCasesFull(files.filter((file) => file.cases.length > 0)) || "No saved test cases match.";
}
