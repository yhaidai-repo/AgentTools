import { TEST_SUITE_TASK_TYPE } from "../testSuite/taskInput";
import type { TestSuiteFormValues } from "../models/TestSuiteFormValues";
import type { TestSuiteInput } from "../models/TestSuiteInput";
import { formLines, formText } from "./formFields";

// The suite fields as typed, kept for a refused form to show again.
export function submittedTestSuite(form: FormData): TestSuiteFormValues {
  const mode = formText(form, "suiteMode");

  return {
    mode: mode === "build" || mode === "regression" ? mode : "",
    repo: String(form.get("suiteRepo") ?? ""),
    features: form.getAll("suiteFeatures").map(String).filter(Boolean),
    notes: String(form.get("suiteNotes") ?? ""),
    build: String(form.get("suiteBuild") ?? ""),
  };
}

// The suite input task_create and schedule_save take; PowerLoom checks it and writes the task's test-suite block. Null for another
// type or without a mode: the description's own block, if any, is checked instead.
export function testSuiteOfForm(form: FormData): TestSuiteInput | null {
  const mode = submittedTestSuite(form).mode;

  if (formText(form, "type") !== TEST_SUITE_TASK_TYPE || mode === "") {
    return null;
  }

  return {
    mode,
    repo: formText(form, "suiteRepo") ?? "",
    features: form.getAll("suiteFeatures").map(String).filter(Boolean),
    notes: formLines(form, "suiteNotes"),
    build: formText(form, "suiteBuild") ?? "",
  };
}
