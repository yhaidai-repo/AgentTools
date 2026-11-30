import type { ToolDefinition } from "@agenttools/runtime";
import type { ReadLog } from "../evidence/ReadLog";
import type { ResultDraft } from "../result/models/ResultDraft";
import { docsReadInRun } from "../stage";
import type { RunWriter } from "../toolset/models/RunWriter";
import type { WriterSettlement } from "../toolset/models/WriterSettlement";
import type { WriterTarget } from "../toolset/models/WriterTarget";
import { commitResearchResult } from "./commitBetterResearch";
import type { BetterResearchDraft } from "./models/BetterResearchDraft";
import { missingOutputProblem } from "../toolset/missingOutputProblem";
import { createResultTool, RESULT_TOOL } from "./resultTool";

export const RESEARCH_RESULT_INTEGRATION = "researchResult";

// write_research_result as a granted writer (stage 2b, 2026-10-23): the research result item (RR) of the run's task, its
// relevant pages. Any agent with the grant gets it; Better Research no longer needs code of its own.
export class ResearchResultWriter implements RunWriter {
  readonly integration = RESEARCH_RESULT_INTEGRATION;
  commitDraft(): unknown { return this.draft; }

  private readonly draft: BetterResearchDraft = { result: null, tasks: [], captures: [], pages: [] };

  tools(log: ReadLog): ToolDefinition<any>[] {
    return [createResultTool(this.draft, log)];
  }

  async commit(target: WriterTarget): Promise<string[]> {
    if (!this.draft.result) {
      return [];
    }

    const extra = { commits: target.repos.commits, docsRead: await docsReadInRun(target.deps, target.runId), docsVault: target.deps.docsVaultName };

    return commitResearchResult(target.deps.powerloomUrl, { rootRunId: target.rootRunId, stepKey: "research-result" }, target.task, target.runId, target.agentId, { result: this.draft.result, pages: this.draft.pages }, target.taskIds, extra);
  }

  completionProblem(): string | null {
    return missingOutputProblem(this.settlement(), RESULT_TOOL);
  }

  // The conclusion stands for write_result when the agent saved the research result and never called it: not_found answers the task.
  impliedResult(): ResultDraft | null {
    const result = this.draft.result;

    if (!result) {
      return null;
    }

    return { status: result.status === "not_found" ? "complete" : result.status, body: result.conclusion, data: null, evidence: [], waitingFor: [] };
  }

  // The research result is the task's output.
  settlement(): WriterSettlement | null {
    return this.draft.result ? null : { kind: "missing", output: "a research result (write_research_result)" };
  }
}
