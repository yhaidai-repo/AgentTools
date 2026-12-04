import { z } from "zod";
import type { Action } from "../models/Action";
import type { ChangedTestCase } from "../models/ChangedTestCase";
import type { UpdateTestCaseInput } from "../models/UpdateTestCaseInput";
import { testCaseIdInput, testCaseRepoInput, testCaseStepsInput, testCaseTextInputs } from "./testCaseInputs";
import { oneLineInput, vaultInput } from "./inputs";

export const updateTestCaseAction: Action<UpdateTestCaseInput & { vault: string }, ChangedTestCase> = {
  name: "testSuite.update",
  description: "Edit one saved test case: any text part (what you send replaces it, what you leave out stays), or approve a Draft case with activate (Draft becomes Active). The change and its reason are added to the case's status line as Updated: <date> (<reason>); the id stays and a retired case is refused (add a new one). Ask the user what to change and why, show them the case's final text, and update it after their yes.",
  input: z.object({
    vault: vaultInput,
    repo: testCaseRepoInput,
    id: testCaseIdInput,
    title: testCaseTextInputs.title.optional(),
    criterion: testCaseTextInputs.criterion.optional(),
    source: testCaseTextInputs.source.optional(),
    steps: testCaseStepsInput.optional().describe("The new steps; they replace the old ones"),
    data: testCaseTextInputs.data.optional(),
    expected: testCaseTextInputs.expected.optional(),
    activate: z.boolean().optional().describe("true: approve a Draft case (it becomes Active)"),
    changeReason: oneLineInput.describe("Why the case changes, for its status line"),
  }),
  async run(context, { vault, ...change }) {
    return context.powerloom.updateTestCase(vault, change);
  },
};
