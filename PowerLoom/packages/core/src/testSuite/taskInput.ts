import { z } from "zod";
import type { Outcome } from "../models/Outcome";
import type { TestSuiteInput } from "../models/TestSuiteInput";

export const TEST_SUITE_TASK_TYPE = "test";
const BLOCK_PATTERN = /\x60{3}test-suite\s*\n([\s\S]*?)\n\x60{3}/;
const BLOCKS = /\x60{3}test-suite\s*\n[\s\S]*?\n\x60{3}/g;
const FEATURE = /^[a-z0-9][a-z0-9-]{0,59}$/;
const NOTE_PATH = /^[^/\\:*?"<>|\r\n][^\\:*?"<>|\r\n]*\.md$/;
const MAX_NOTES = 5;

// What a test task's suite input holds, taken the same way by task_create, schedule_save and the New task form: it becomes the ` ```test-suite ` block of
// the task's description, so a schedule or a flow's task target carries it. `regression` replays the Active cases of `features`; `build` plans and saves cases.
export const testSuiteInput: z.ZodType<TestSuiteInput> = z.object({
  mode: z.enum(["build", "regression"]).describe("build: plan, run and save cases for what is under test; regression: replay the saved Active cases of the features, no new plan"),
  repo: z.string().trim().min(1).regex(/^[A-Za-z0-9._ -]+$/, "letters, digits, spaces and . _ - only").describe("The catalogue repo whose test cases are used (list_repos)"),
  features: z.array(z.string().trim().regex(FEATURE, "a feature slug: lowercase letters, digits and -")).max(30).default([]).describe("The feature slugs (the files of the repo's test cases); regression replays these"),
  notes: z.array(z.string().trim().min(1).max(300).regex(NOTE_PATH, "a vault path of a .md note").refine((path) => !path.includes(".."), "no ..")).max(MAX_NOTES).default([]).describe(`Vault paths of feature notes the cases are checked against (the criteria), at most ${MAX_NOTES}`),
  build: z.string().trim().max(200).default("").describe("What is under test (commit or version) when no branch is named"),
});

const MISSING_BLOCK = "A test-suite block of the description is invalid";

// The description a new test task (or a schedule's tasks) is saved with: given inputs replace any test-suite block in it; without them the description keeps
// the block it has (checked) or none. Another type has no suite input: giving one is refused, so it isn't silently dropped.
export function testSuiteTaskDescription(type: string, description: string, input: TestSuiteInput | null): Outcome<string> {
  if (type !== TEST_SUITE_TASK_TYPE) {
    return input === null ? { ok: true, value: description } : { ok: false, error: `testSuite belongs to tasks of type ${TEST_SUITE_TASK_TYPE}, not ${type}.` };
  }

  if (input) {
    return withBlock(description, input);
  }

  const problem = testSuiteProblem(description);

  return problem === null ? { ok: true, value: description } : { ok: false, error: `${MISSING_BLOCK}: ${problem}` };
}

// The suite input a task's description carries; null when it has no block or the block is invalid.
export function testSuiteOfDescription(body: string): TestSuiteInput | null {
  const parsed = parseBlock(body);

  return parsed?.ok ? parsed.value : null;
}

// Why a description's test-suite block can't be used; null when it has none or a valid one.
export function testSuiteProblem(body: string): string | null {
  const parsed = parseBlock(body);

  return parsed === null || parsed.ok ? null : parsed.error;
}

export function testSuiteBlock(input: TestSuiteInput): string {
  return "\n\n\x60\x60\x60test-suite\n" + JSON.stringify(input, null, 2) + "\n\x60\x60\x60";
}

function withBlock(description: string, input: TestSuiteInput): Outcome<string> {
  const parsed = testSuiteInput.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "Invalid testSuite input: " + z.prettifyError(parsed.error) };
  }

  return { ok: true, value: description.replace(BLOCKS, "").trim() + testSuiteBlock(parsed.data) };
}

function parseBlock(body: string): Outcome<TestSuiteInput> | null {
  const match = BLOCK_PATTERN.exec(body);

  if (!match) {
    return null;
  }

  try {
    const parsed = testSuiteInput.safeParse(JSON.parse(match[1]));

    return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: z.prettifyError(parsed.error) };
  } catch {
    return { ok: false, error: "the block is not JSON" };
  }
}
