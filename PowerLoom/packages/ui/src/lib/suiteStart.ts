import type { TaskFormValues, TestSuiteFormValues } from "@powerloom/core";
import { testSuiteOfDescription } from "@powerloom/core/src/testSuite/taskInput";

const BLOCKS = /\x60{3}test-suite\s*\n[\s\S]*?\n\x60{3}/g;

// What the suite fields start with: what a refused form had typed, else the test-suite block of a saved schedule's description, else none.
export function suiteStartOf(values: Pick<TaskFormValues, "suite" | "description">): TestSuiteFormValues {
  if (values.suite) {
    return values.suite;
  }

  const input = testSuiteOfDescription(values.description);

  return input ? { mode: input.mode, repo: input.repo, features: input.features, notes: input.notes.join("\n"), build: input.build } : { mode: "", repo: "", features: [], notes: "", build: "" };
}

// The block lives in the fields, not in the description box.
export function withoutSuiteBlock(description: string): string {
  return description.replace(BLOCKS, "").trim();
}
