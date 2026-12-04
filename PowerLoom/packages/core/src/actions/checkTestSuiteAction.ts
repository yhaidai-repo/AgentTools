import { z } from "zod";
import type { Action } from "../models/Action";
import type { TestSuiteCheck } from "../models/TestSuiteCheck";
import { checkTestSuite } from "../testSuite/testSuiteCheck";
import { testCaseRepoInput } from "./testCaseInputs";
import { testCaseFilesOf } from "./testCaseFiles";
import { vaultNoteExists } from "./testSuiteNotes";
import { vaultInput } from "./inputs";

type CheckTestSuiteInput = { vault: string; repo: string };

// A repo's saved test cases checked by code, never changed.
export const checkTestSuiteAction: Action<CheckTestSuiteInput, TestSuiteCheck> = {
  name: "testSuite.check",
  effect: "read",
  description: "Check a repo's saved test cases (test-cases/<repo folder>/<feature>.md) by code: cases of one feature with the same title (duplicateTitles), an id used in two notes (duplicateIds), [[note]] links in a case's Source that no note answers to (missingSources), feature notes a note lists that don't exist (missingFeatureNotes), Active cases that never ran (neverRun) and features that list no feature notes (featuresWithoutNotes). It does not judge whether a case still matches the product. Changes nothing.",
  input: z.object({
    vault: vaultInput,
    repo: testCaseRepoInput,
  }),
  async run(context, input) {
    const read = await testCaseFilesOf(context, input.vault, [input.repo]);

    if (!read.ok) {
      return read;
    }

    if (read.value.files.length === 0) {
      return { ok: false, error: `${input.vault} has no test cases for ${input.repo}.` };
    }

    const noteExists = await vaultNoteExists(read.value.root);

    return { ok: true, value: checkTestSuite(read.value.files[0].repo, read.value.files, noteExists) };
  },
};
