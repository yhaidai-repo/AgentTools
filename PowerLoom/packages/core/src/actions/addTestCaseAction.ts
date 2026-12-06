import { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { AddTestCaseInput } from "../models/AddTestCaseInput";
import type { ChangedTestCase } from "../models/ChangedTestCase";
import { testCaseFeatureInput, testCaseFeatureNotesInput, testCaseRepoInput, testCaseStepsInput, testCaseTextInputs } from "./testCaseInputs";
import { testCaseVaultOf } from "./testCaseVault";
import { vaultInput } from "./inputs";

const caseInputs = {
  repo: testCaseRepoInput,
  feature: testCaseFeatureInput,
  featureNotes: testCaseFeatureNotesInput,
  title: testCaseTextInputs.title,
  criterion: testCaseTextInputs.criterion,
  source: testCaseTextInputs.source,
  steps: testCaseStepsInput,
  data: testCaseTextInputs.data.optional(),
  expected: testCaseTextInputs.expected,
};

// testSuite_add for a chat: the user is here to say yes, so the case goes into the note at once, Active unless they want a Draft. A run's agent
// writes a case without running it: always a Draft with origin agent, and approving it stays a person's (KI-046, user decision 2026-12-07).
export const addTestCaseAction: Action<AddTestCaseInput & { vault?: string }, ChangedTestCase> = {
  name: "testSuite.add",
  description: "Add a test case to a repo's saved cases (test-cases/<repo folder>/<feature>.md): Active, origin hand, with the next free id (ids are per repo and never reused); with draft true it is a Draft, approved later with testSuite_update activate or on the Test cases tab. The same open case already in that feature (same title and criterion) is merged, not added twice; merged into a Draft (change merged-draft), it stays a Draft until the user approves it with testSuite_update activate. A feature that has no note yet needs featureNotes: vault paths of notes that exist, which are its criteria. Ask the user for the repo, the feature, the title, the criterion the case proves, its source, the steps, the data and the expected result; never invent them. Show the user the final text of the case and add it after their yes.",
  input: z.object({
    vault: vaultInput,
    ...caseInputs,
    draft: z.boolean().optional().describe("true: save the case as a Draft, to approve later; left out: Active"),
  }),
  inRun: {
    description: "Add a test case to the saved cases of a repo this run tests (test-cases/<repo folder>/<feature>.md) without running it: it is saved as a Draft written by an agent, with the next free id, and a person approves it before regression runs replay it. The same open case already in that feature (same title and criterion) is merged, not added twice. Name the feature (a slug of the repo's features, or a new one) and the source of its criterion (PBI-<id> AC <n>, [[feature note]] § heading). A test report's cases are saved with the report: don't add them here too.",
    input: z.object(caseInputs),
  },
  async run(context, { vault, ...testCase }) {
    const target = testCaseVaultOf(context, vault, testCase.repo);

    if (!target.ok) {
      return target;
    }

    return context.powerloom.addTestCase(target.value, caseAddedBy(context, testCase));
  },
};

// A run's case is its agent's and waits for a person's approval, whatever its input says.
function caseAddedBy(context: ActionContext, testCase: AddTestCaseInput): AddTestCaseInput {
  return context.callingRun ? { ...testCase, draft: true, origin: "agent" } : testCase;
}
