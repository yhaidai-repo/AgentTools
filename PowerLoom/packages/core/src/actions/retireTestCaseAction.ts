import { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { ChangedTestCase } from "../models/ChangedTestCase";
import type { RetireTestCaseInput } from "../models/RetireTestCaseInput";
import { testCaseIdInput, testCaseRepoInput } from "./testCaseInputs";
import { testCaseVaultOf } from "./testCaseVault";
import { oneLineInput, vaultInput } from "./inputs";

const retirementInputs = {
  repo: testCaseRepoInput,
  id: testCaseIdInput,
  reason: oneLineInput.describe("Why the case is retired"),
  replacedBy: testCaseIdInput.optional().describe("The case that replaces it; leave out when none does"),
};

export const retireTestCaseAction: Action<RetireTestCaseInput & { vault?: string }, ChangedTestCase> = {
  name: "testSuite.retire",
  description: "Take a saved test case out of use, with the reason: with replacedBy (the id of the case that now covers it) the status line says replaced by <id> (<date>); without it, retired (<date>). The case keeps its id, which is never reused, and regression runs skip it. Ask the user which case, why, and what replaces it, if anything; show them the result and retire it after their yes.",
  input: z.object({ vault: vaultInput, ...retirementInputs }),
  inRun: {
    description: "Take a saved test case of a repo this run tests out of use, with the reason: with replacedBy (the id of the case that now covers it) the status line says replaced by <id> (<date>); without it, retired (<date>). The case keeps its id, which is never reused, and regression runs skip it. You retire only a Draft an agent wrote (a duplicate, a criterion that no longer exists, a case another replaces); any other case is refused: ask a person to retire it.",
    input: z.object(retirementInputs),
  },
  async run(context, { vault, ...retirement }) {
    const target = testCaseVaultOf(context, vault, retirement.repo);

    if (!target.ok) {
      return target;
    }

    return context.powerloom.retireTestCase(target.value, retirementBy(context, retirement));
  },
};

// The API lets a run retire only a Draft an agent wrote (KI-046).
function retirementBy(context: ActionContext, retirement: RetireTestCaseInput): RetireTestCaseInput {
  return context.callingRun ? { ...retirement, byAgent: true } : retirement;
}
