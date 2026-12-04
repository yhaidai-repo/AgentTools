import { z } from "zod";
import type { Action } from "../models/Action";
import type { ChangedTestCase } from "../models/ChangedTestCase";
import type { RetireTestCaseInput } from "../models/RetireTestCaseInput";
import { testCaseIdInput, testCaseRepoInput } from "./testCaseInputs";
import { oneLineInput, vaultInput } from "./inputs";

export const retireTestCaseAction: Action<RetireTestCaseInput & { vault: string }, ChangedTestCase> = {
  name: "testSuite.retire",
  description: "Take a saved test case out of use, with the reason: with replacedBy (the id of the case that now covers it) the status line says replaced by <id> (<date>); without it, retired (<date>). The case keeps its id, which is never reused, and regression runs skip it. Ask the user which case, why, and what replaces it, if anything; show them the result and retire it after their yes.",
  input: z.object({
    vault: vaultInput,
    repo: testCaseRepoInput,
    id: testCaseIdInput,
    reason: oneLineInput.describe("Why the case is retired"),
    replacedBy: testCaseIdInput.optional().describe("The case that replaces it; leave out when none does"),
  }),
  async run(context, { vault, ...retirement }) {
    return context.powerloom.retireTestCase(vault, retirement);
  },
};
