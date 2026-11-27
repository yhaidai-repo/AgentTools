import { actionToolName, readTestCasesAction, type OutsideAccessContext, type TestCaseGrant } from "@powerloom/core";
import { TEST_CASES, adoFailure, adoResource } from "../ado/adoToolResults";
import type { AdoAccess } from "../models/AdoAccess";
import type { AgentDeps } from "../models/AgentDeps";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import type { TestCaseRecord } from "../models/TestCaseRecord";
import { callOutside, outcomeOfCall } from "../outsideAccess";
import { fetchTestCases } from "./fetchTestCases";
import { saveTestCases } from "./saveTestCases";

// Reads Azure DevOps with the vault's PAT and saves what it read to the PBI; logged like every outside read.
export function testCaseGrantOf(deps: AgentDeps, context: OutsideAccessContext, access: AdoAccess): TestCaseGrant {
  const read = async (pbiId: number) => outcomeOfCall(await callOutside(deps.outside, context, {
    tool: actionToolName(readTestCasesAction.name),
    resource: adoResource(access, TEST_CASES),
    request: `Tested By of PBI-${pbiId}`,
    run: () => readAndSave(deps, access, pbiId),
  }));

  return { ...(context.pbiId === null ? {} : { ownPbiId: context.pbiId }), read };
}

async function readAndSave(deps: AgentDeps, access: AdoAccess, pbiId: number): Promise<OutsideToolResult> {
  try {
    const cases = await fetchTestCases(access.client, pbiId);

    await saveTestCases(deps.powerloomUrl, pbiId, cases);

    return { text: listText(pbiId, cases), rows: cases.length };
  } catch (error) {
    return adoFailure(error);
  }
}

function listText(pbiId: number, cases: TestCaseRecord[]): string {
  if (cases.length === 0) {
    return `PBI-${pbiId} links no Test Cases in Azure DevOps.`;
  }

  const lines = cases.map((item) => `- TC-${item.adoId} (${item.state}, ${stepCount(item)} steps): ${item.title}`);

  return [`${cases.length} Test Case(s) of PBI-${pbiId}, saved to the PBI. Read one in full with ref_read(TC-${cases[0].adoId}).`, ...lines].join("\n");
}

function stepCount(item: TestCaseRecord): number {
  return item.stepsMd.split("\n").filter((line) => /^\d+\. /.test(line)).length;
}
