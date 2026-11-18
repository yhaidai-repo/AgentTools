import { flowMarkersOf } from "@powerloom/core";
import { localItem } from "@powerloom/db";
import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { and, eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { z } from "zod";
import { evidenceInput } from "../evidence/evidenceInput";
import { evidenceProblems } from "../evidence/evidenceProblems";
import type { ReadLog } from "../evidence/ReadLog";
import type { TaskContext } from "../models/TaskContext";
import { insertHumanTask } from "../taskCreation/commitCreatedTasks";
import { postBug } from "./postBug";

type ItemRow = typeof localItem.$inferSelect;
type Input = z.infer<z.ZodObject<typeof INPUT>>;

export const REPORT_BUGS_INTEGRATION = "reportBugs";
export const REPORT_BUG_TOOL = "report_bug";

const MAX_BUGS_PER_RUN = 10;
const BUG_MARKER = "[BUG]";

const INPUT = {
  title: z.string().min(1).max(240).describe("What is wrong, in one line, as a bug title"),
  description_md: z.string().min(1).describe("The repro in Markdown: steps as run, expected vs actual, where it was seen, the evidence and the recording when there are any"),
  evidence: evidenceInput,
  priority: z.number().int().min(1).max(4).optional().describe("1 = blocks the feature … 4 = cosmetic"),
  parent: z.string().optional().describe("The PBI the bug was found on (id or link); left out, the PBI of your task"),
};

// The one bug tool of every agent whose Config grants it (user decision 2026-11-11), the same path as a chat's bug_report: a PowerLoom
// bug under the PBI, linked to this task and run, published as the New bug event; a bug found by a task of a flow execution is that
// execution's and publishes nothing. The call creates the bug at once and answers with its id to cite. A task without a PBI has no
// PBI to hang a bug on: the bug is a task for a person titled [BUG], under this task, carrying its flow markers so a flow waits for it.
export function createReportBugTools(context: TaskContext, task: ItemRow, runId: number, readLog: ReadLog): ToolDefinition<any>[] {
  if (context.agent.capabilities.integrations?.[REPORT_BUGS_INTEGRATION] !== true) {
    return [];
  }

  let reported = 0;

  return [defineTool({
    name: REPORT_BUG_TOOL,
    annotations: { readOnly: false },
    description: "Report a bug you found: a failure you proved (steps as run, expected vs actual, with evidence from what this run read), not a problem of the plan, the data or the environment (that is a finding or a question). It becomes a PowerLoom bug under the PBI, linked to your task and run, and publishes the New bug event for the flows; no Management task is made. One call per distinct failure. Answers with the bug's id to cite in your result or report.",
    input: INPUT,
    handler: async (input: Input) => {
      const problems = [...evidenceProblems(input.evidence, readLog), ...capProblems(reported)];

      if (problems.length > 0) {
        return { text: `Not reported, fix and retry: ${problems.join("; ")}.`, isError: true };
      }

      reported += 1;

      return { text: `Reported as ${await report(context, task, runId, withEvidence(input))}. Cite it in your result.` };
    },
    replayOnResume: true,
  })];
}

function capProblems(reported: number): string[] {
  return reported >= MAX_BUGS_PER_RUN ? [`at most ${MAX_BUGS_PER_RUN} bugs per run; put the rest into your result`] : [];
}

// The evidence the run read goes with the repro, as the next agent and the person read it.
function withEvidence(input: Input): Input {
  const lines = input.evidence.map((item) => `- ${item.ref}: ${item.note}`);

  return { ...input, description_md: `${input.description_md.trim()}\n\n**Evidence**\n${lines.join("\n")}` };
}

async function report(context: TaskContext, task: ItemRow, runId: number, input: Input): Promise<string> {
  const parent = input.parent?.trim() || (task.pbiId === null ? null : String(task.pbiId));

  if (parent === null) {
    return await reportAsHumanTask(context, task, runId, input);
  }

  const request = { parent, title: input.title.trim(), descriptionMd: input.description_md.trim(), priority: input.priority ?? null, actor: `agent:${context.agent.id}`, clientRequestId: identityOf(context, task, parent, input), reportingTaskId: task.id, reportingRunId: runId };

  return await postBug(context.deps.powerloomUrl, request);
}

// A bug reported twice by a replayed call is one task: the title names it under this task.
async function reportAsHumanTask(context: TaskContext, task: ItemRow, runId: number, input: Input): Promise<string> {
  const { db } = context.deps;
  const title = `${BUG_MARKER} ${input.title.trim()}`.slice(0, 120);
  const [existing] = await db.select({ id: localItem.id }).from(localItem).where(and(eq(localItem.parentId, task.id), eq(localItem.kind, "human"), eq(localItem.title, title)));

  if (existing) {
    return existing.id;
  }

  const commitContext = { pbiId: null, vault: task.vault, parentTaskId: task.id, agent: context.agent.id, runId, depth: 0, docsVault: task.vault, flow: flowMarkersOf(task.data) };

  return await insertHumanTask(context.deps.powerloomUrl, { rootRunId: runId, stepKey: `report-bug:${identityOf(context, task, task.id, input)}` }, commitContext, { title, body: input.description_md.trim(), data: {} });
}

function identityOf(context: TaskContext, task: ItemRow, parent: string, input: Input): string {
  return `${context.agent.id}:${createHash("sha256").update(JSON.stringify([task.id, parent, input.title.trim(), input.description_md.trim(), input.priority ?? null])).digest("hex")}`;
}
