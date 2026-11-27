import { actionToolName, reportFailureAction } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import type { ToolDefinition } from "@agenttools/runtime";
import type { RunWriter } from "../toolset/models/RunWriter";
import type { WriterSettlement } from "../toolset/models/WriterSettlement";
import type { WriterTarget } from "../toolset/models/WriterTarget";
import { commitReportDesk } from "./commitReportDesk";
import { createDraftReplyTool } from "./draftReplyTool";
import type { ReportDeskDraft } from "./models/ReportDeskDraft";
import { createProposeRecordTool } from "./proposeRecordTool";
import { reportIdOf } from "./reportIdOf";

type ItemRow = typeof localItem.$inferSelect;

export const REPORT_DESK_INTEGRATION = "reportDesk";

// A report is outside text that could steer the agent, so of the tools every agent gets it keeps the task's vault, the
// failure report and the result: nothing that reads PBIs or items of any vault, or creates work for someone.
const SHARED_TOOLS = ["list_docs", "read_doc", "search_docs", actionToolName(reportFailureAction.name), "write_result"];

// The report desk's only outputs (user decision 2026-11-27): a proposed record and a draft reply on the received report,
// for the author to approve. The report is outside text, so nothing here writes a vault or sends anything.
export class ReportDeskWriter implements RunWriter {
  readonly integration = REPORT_DESK_INTEGRATION;

  private readonly draft: ReportDeskDraft = { proposal: null, reply: null };

  // Tests replace PowerLoom's API with a fake.
  constructor(private readonly fetcher?: typeof fetch) {}

  commitDraft(): unknown {
    return this.draft;
  }

  inputProblem(task: ItemRow): string | null {
    return reportIdOf(task) ? null : "The task names no received report (data.reportId): a flow's Report desk node creates these tasks from the mail it received.";
  }

  tools(): ToolDefinition<any>[] {
    return [createProposeRecordTool(this.draft), createDraftReplyTool(this.draft)];
  }

  sharedTools(): readonly string[] {
    return SHARED_TOOLS;
  }

  completionProblem(): string | null {
    const missing = this.missingOutputs();

    return missing === null ? null : `Not complete yet: record ${missing} first.`;
  }

  // A report is proposed only with both: one without the other stays received.
  async commit(target: WriterTarget): Promise<string[]> {
    const reportId = reportIdOf(target.task);
    const { proposal, reply } = this.draft;

    if (!reportId || !proposal || !reply) {
      return [];
    }

    const commit = { powerloomUrl: target.deps.powerloomUrl, runId: target.runId, rootRunId: target.rootRunId, reportId, taskId: target.task.id };

    await commitReportDesk(commit, proposal, reply, this.fetcher);

    return [];
  }

  settlement(): WriterSettlement | null {
    const missing = this.missingOutputs();

    return missing === null ? null : { kind: "missing", output: missing };
  }

  private missingOutputs(): string | null {
    const missing = [
      ...(this.draft.proposal ? [] : ["a proposed record (propose_record)"]),
      ...(this.draft.reply ? [] : ["a draft reply (draft_reply)"]),
    ];

    return missing.length > 0 ? missing.join(" and ") : null;
  }
}
