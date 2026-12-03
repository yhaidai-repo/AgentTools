import { z } from "zod";
import type { Action } from "../models/Action";
import type { AddTestCaseInput } from "../models/AddTestCaseInput";
import type { ChangedTestCase } from "../models/ChangedTestCase";
import { testCaseFeatureInput, testCaseFeatureNotesInput, testCaseRepoInput, testCaseStepsInput, testCaseTextInputs } from "./testCaseInputs";
import { vaultInput } from "./inputs";

// testSuite_add for a chat: the user is here to say yes, so the case goes into the note at once.
export const addTestCaseAction: Action<AddTestCaseInput & { vault: string }, ChangedTestCase> = {
  name: "testSuite.add",
  description: "Add a test case to a repo's saved cases (test-cases/<repo folder>/<feature>.md): Active, origin hand, with the next free id (ids are per repo and never reused); the same active case already in that feature (same title and criterion) is merged, not added twice. A feature that has no note yet needs featureNotes: vault paths of notes that exist, which are its criteria. Ask the user for the repo, the feature, the title, the criterion the case proves, its source, the steps, the data and the expected result; never invent them. Show the user the final text of the case and add it after their yes.",
  input: z.object({
    vault: vaultInput,
    repo: testCaseRepoInput,
    feature: testCaseFeatureInput,
    featureNotes: testCaseFeatureNotesInput,
    title: testCaseTextInputs.title,
    criterion: testCaseTextInputs.criterion,
    source: testCaseTextInputs.source,
    steps: testCaseStepsInput,
    data: testCaseTextInputs.data.optional(),
    expected: testCaseTextInputs.expected,
  }),
  async run(context, { vault, ...testCase }) {
    return context.powerloom.addTestCase(vault, testCase);
  },
};
