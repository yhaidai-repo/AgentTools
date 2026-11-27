import { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { ActionRunForm } from "../models/ActionRunForm";
import type { ReadTestCasesInput } from "../models/ReadTestCasesInput";
import { pbiIdInput } from "./inputs";

const NOT_GRANTED = "Test Cases can't be read here: it needs Azure DevOps switched on in the agent's Config, on a vault with its Azure DevOps integration on.";

const pbiInput = z.object({ pbiId: pbiIdInput });

// read_test_cases (user decision 2026-10-13), one of the Azure DevOps tools: the Test Cases a PBI links (Tested By) are
// read, saved to the PBI (TC-<id>, part of its context for every later agent and chat) and listed. A run reads its
// task's PBI only. It writes to PowerLoom, so it is not a read.
export const readTestCasesAction: Action<ReadTestCasesInput, { text: string }> = {
  name: "read_test_cases",
  description: `${descriptionOf("a PBI")} Show the user the list.`,
  input: pbiInput,
  sessionForm: ownPbiForm,
  async run(context, input) {
    return context.testCases ? context.testCases.read(input.pbiId) : { ok: false, error: NOT_GRANTED };
  },
};

// A run's agent is told which PBI it reads.
function ownPbiForm(context: ActionContext): ActionRunForm<ReadTestCasesInput> | undefined {
  const pbiId = context.testCases?.ownPbiId;

  return pbiId === undefined ? undefined : { description: descriptionOf(`PBI-${pbiId}`), input: pbiInput };
}

function descriptionOf(pbi: string): string {
  return `Read the Azure DevOps Test Cases that test ${pbi} (its Tested By links), with their steps and expected results, and save them to the PBI. Lists them; read one in full with ref_read(TC-<id>). Call it again to refresh after the test cases change in ADO.`;
}
