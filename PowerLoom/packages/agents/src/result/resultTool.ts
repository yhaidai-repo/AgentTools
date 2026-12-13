import { blockedSummaryProblem, bodyWithDetails } from "@powerloom/core";
import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { z } from "zod";
import { optionalEvidenceInput } from "../evidence/evidenceInput";
import { evidenceProblems } from "../evidence/evidenceProblems";
import type { ReadLog } from "../evidence/ReadLog";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { ClosedItem } from "../tasks/models/ClosedItem";
import type { ResultDraft } from "./models/ResultDraft";
import type { ResultFormat } from "./models/ResultFormat";
import type { RunResult } from "./RunResult";

type Input = z.infer<z.ZodObject<typeof INPUT>>;

export const RESULT_TOOL = "write_result";

const ITEM_REF = /^([A-Z]{1,3}-\d+(-\d+)?|new:\d+)$/;
const NEW_REF = /^new:(\d+)$/;

const INPUT = {
  status: z.enum(["complete", "partial", "blocked"]).describe("complete: the task is done (also when a bounded search found nothing and that answers it: your own result tool's not_found); partial: what you have so far, or a search cut short; blocked: something stops you, named in the result (the question or task you created)"),
  body: z.string().min(1).describe("The result in Markdown, in the sections your instructions ask for; the first line is its one-line summary. Keep it short and first: the outcome in 1 line, a blocker in 1-2 lines with one error line, what the user must do in 1 line. A blocked result's body is at most 8 lines"),
  details: z.string().optional().describe("The long parts the reader opens on demand: logs, the acceptance table, evidence lists, source line references. Stored under a Details heading after the body, which the page folds away"),
  data: z.record(z.string(), z.unknown()).optional().describe("The structured result, when your instructions ask for one"),
  evidence: optionalEvidenceInput.describe("Every source the result relies on"),
  waiting_for: z.array(z.string().regex(ITEM_REF, "an item id such as Q-30474-004, or new:<n> of a task or hand-off made earlier in this run")).optional().describe("For status partial or blocked: the ids of open items (questions, tasks) the result waits for, or new:<n> of a task or hand-off you made earlier in this run. The task runs again once they close; a result with status blocked, nothing created and nothing named here becomes a question to the user listing what is missing (put the missing facts as bullet lines in the body; on an Auto flow the run goes on with a stated assumption). A partial result with nothing handed off, created or named here is run once more; if it ends partial again it becomes a question to the user (make the first line say what is done and put what is missing as bullet lines in the body)"),
};

// The one way any agent records what its run produced (user decision 2026-10-22): one result per run, kept as the task's
// history and rendered under the task in the backlog vault. Agents with a result tool of their own call this one too.
// `closedOf` names the waiting_for items that are closed already: a task never waits for those, so a live call naming one
// is refused while the agent can still read it and go on; a call taken again on resume is kept, and the settlement
// releases the task instead.
export function createResultTool(result: RunResult, readLog: ReadLog, created: readonly CreatedTask[] = [], completionProblem: () => string | null = () => null, closedOf: (ids: string[]) => Promise<ClosedItem[]> = async () => [], format: ResultFormat | null = null, documentProblem: (text: string) => string | null = () => null): ToolDefinition<any> {
  const record = async (input: Input, isLive: boolean) => {
    const closed = isLive ? closedWaitProblems(await closedOf(existingRefs(input.waiting_for ?? []))) : [];
    const problems = [...evidenceProblems(input.evidence, readLog), ...unknownNewRefs(input.waiting_for ?? [], created.length), ...closed, ...completionProblems(input.status, completionProblem), ...summaryProblems(input), ...unnamedDocumentProblems(input, documentProblem), ...(format?.problems(input.status, input.data) ?? [])];

    if (problems.length > 0) {
      return { text: `Result not recorded, fix and call again:\n- ${problems.join("\n- ")}`, isError: true };
    }

    const draft = toDraft(input, format);

    result.record(format ? format.contain(draft) : draft);

    return { text: `Result recorded (${input.status}).` };
  };

  return defineTool({
    name: RESULT_TOOL,
    annotations: { readOnly: false },
    description: "Record this run's result: its status, the result in Markdown and the evidence behind it. Before long work, record it with status partial, so a run cut short keeps what it has; each call replaces the earlier one, and the last one, after your role's own output, is the run's. A question or task you created for what blocks you is reported here with status blocked.",
    input: INPUT,
    handler: (input: Input) => record(input, true),
    replayHandler: (input: Input) => record(input, false),
    replayOnResume: true,
  });
}

function existingRefs(waitingFor: string[]): string[] {
  return waitingFor.filter((ref) => !NEW_REF.test(ref));
}

function closedWaitProblems(closed: ClosedItem[]): string[] {
  return closed.map((item) => `waiting_for ${item.id} is ${item.status} already, so there is nothing to wait for: read it with ref_read and go on, or leave it out`);
}

function summaryProblems(input: Input): string[] {
  const problem = input.status === "blocked" ? blockedSummaryProblem(input.body) : null;

  return problem === null ? [] : [problem];
}

// A partial result is the checkpoint before long work; only the result that ends the work must name the unread documents.
function unnamedDocumentProblems(input: Input, documentProblem: (text: string) => string | null): string[] {
  const problem = input.status === "partial" ? null : documentProblem(`${input.body}\n${input.details ?? ""}`);

  return problem === null ? [] : [problem];
}

function completionProblems(status: Input["status"], completionProblem: () => string | null): string[] {
  const problem = status === "complete" ? completionProblem() : null;

  return problem === null ? [] : [problem];
}

// A new:<n> names the n-th task or hand-off made so far; the id written for it replaces it when the run commits.
function unknownNewRefs(waitingFor: string[], createdCount: number): string[] {
  return waitingFor
    .filter((ref) => isUnknownNewRef(ref, createdCount))
    .map((ref) => `waiting_for ${ref} is not a task or hand-off made earlier in this run (${createdCount} so far)`);
}

function isUnknownNewRef(ref: string, createdCount: number): boolean {
  const created = NEW_REF.exec(ref);

  return created !== null && (Number(created[1]) < 1 || Number(created[1]) > createdCount);
}

function toDraft(input: Input, format: ResultFormat | null): ResultDraft {
  const shaped = format?.shape(input.data) ?? null;
  const body = shaped ? bodyWithDetails(shaped.body, shaped.details) : bodyWithDetails(input.body, input.details);

  return { status: input.status, body, data: input.data ?? null, evidence: input.evidence, waitingFor: input.waiting_for ?? [] };
}
