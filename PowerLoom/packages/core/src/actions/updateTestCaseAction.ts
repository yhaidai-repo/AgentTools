import { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { ChangedTestCase } from "../models/ChangedTestCase";
import type { UpdateTestCaseInput } from "../models/UpdateTestCaseInput";
import { testCaseIdInput, testCaseRepoInput, testCaseStepsInput, testCaseTextInputs } from "./testCaseInputs";
import { testCaseVaultOf } from "./testCaseVault";
import { oneLineInput, vaultInput } from "./inputs";

const changeInputs = {
  repo: testCaseRepoInput,
  id: testCaseIdInput,
  title: testCaseTextInputs.title.optional(),
  criterion: testCaseTextInputs.criterion.optional(),
  source: testCaseTextInputs.source.optional(),
  steps: testCaseStepsInput.optional().describe("The new steps; they replace the old ones"),
  data: testCaseTextInputs.data.optional(),
  expected: testCaseTextInputs.expected.optional(),
  changeReason: oneLineInput.describe("Why the case changes, for its status line"),
};

export const updateTestCaseAction: Action<UpdateTestCaseInput & { vault?: string }, ChangedTestCase> = {
  name: "testSuite.update",
  description: "Edit one saved test case: any text part (what you send replaces it, what you leave out stays), or approve a Draft case with activate (Draft becomes Active). The change and its reason are added to the case's status line as Updated: <date> (<reason>); the id stays and a retired case is refused (add a new one). Ask the user what to change and why, show them the case's final text, and update it after their yes.",
  input: z.object({
    vault: vaultInput,
    ...changeInputs,
    activate: z.boolean().optional().describe("true: approve a Draft case (it becomes Active)"),
  }),
  inRun: {
    description: "Edit one saved test case of a repo this run tests: any text part (what you send replaces it, what you leave out stays), with the reason and basedOn, the case's version as testSuite_read gave it. The change and its reason are added to the case's status line as Updated: <date> (<reason>); an Active case you change becomes a Draft again, for a person to approve. A case changed since you read it is refused (read it again), and so is a retired one (add a new one). Approving a Draft is a person's, not yours.",
    input: z.object({
      ...changeInputs,
      basedOn: z.string().trim().regex(/^[0-9a-f]{12}$/, "the 12 hex characters of Version of CASE-<n>").describe("The case's version as testSuite_read gave it (Version of CASE-<n>)"),
    }),
  },
  async run(context, { vault, ...change }) {
    const target = testCaseVaultOf(context, vault, change.repo);

    if (!target.ok) {
      return target;
    }

    return context.powerloom.updateTestCase(target.value, changeBy(context, change));
  },
};

// Activating a Draft stays with people and chats (KI-046): a run's call never approves one, whatever its input says, and the API redrafts an
// Active case it edits.
function changeBy(context: ActionContext, change: UpdateTestCaseInput): UpdateTestCaseInput {
  if (!context.callingRun) {
    return change;
  }

  const { activate: _activate, ...text } = change;

  return { ...text, byAgent: true };
}
