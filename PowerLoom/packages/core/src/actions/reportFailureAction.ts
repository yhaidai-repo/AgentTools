import { FAILURE_IMPACTS, FAILURE_KINDS, FAILURE_WORKAROUNDS } from "@powerloom/db";
import { z } from "zod";
import { actionToolName } from "../actionToolName";
import { MAX_REPORTS_PER_RUN } from "../failureReports/FailureReportRun";
import { reportChatFailure } from "../failureReports/reportChatFailure";
import { reportRunFailure } from "../failureReports/reportRunFailure";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { Outcome } from "../models/Outcome";
import type { RunFailureInput } from "../models/RunFailureInput";
import { pbiIdInput, vaultInput } from "./inputs";

const POWERLOOM_MCP = "PowerLoom MCP";
const CHAT_AGENT = "chat";

const toolInput = z.string().trim().min(1).max(80);
const targetInput = z.string().trim().min(1).max(200);
const sawInput = z.string().trim().min(1).max(400);
const insteadInput = z.string().trim().min(1).max(300);

const input = z.object({
  vault: vaultInput,
  kind: z.enum(FAILURE_KINDS).describe("tool_error: a PowerLoom tool failed and a retry didn't fix it; powerloom_unavailable: the PowerLoom server isn't answering or its tools are missing; no_results: a PowerLoom read gave nothing it should have; access_missing; limit_reached; other"),
  tool: toolInput.describe(`The PowerLoom MCP tool that failed, as named (ref_read, run_events, sql_execute, logs_read, start_stack), or '${POWERLOOM_MCP}' for the server itself. Failures of your own tools (web search, shell, editor) are not reported here`),
  target: targetInput.optional().describe("What it was aimed at, e.g. a PBI or run id or a vault; the tool's name when left out. Never data a tool returned"),
  saw: sawInput.describe("What happened, as you saw it: the error text or what was wrong. Never secrets or data a tool returned"),
  workaround: z.enum(FAILURE_WORKAROUNDS).describe("What you did next: other_tool, other_query, continued_without or stopped"),
  instead: insteadInput.optional().describe("In words, what you did instead"),
  impact: z.enum(FAILURE_IMPACTS).describe("How it changes your answer: none, weaker_evidence, gap_in_result or blocked"),
  pbiId: pbiIdInput.optional().describe("The PBI you were working on, when one"),
});

const runInput = z.object({
  kind: z.enum(FAILURE_KINDS).describe("no_results: a search that gave nothing it should have; source_unreachable: a page that didn't load or search engines that didn't respond; tool_error: a tool failed and a retry didn't fix it; access_missing: you lack access; limit_reached: a cap or quota; powerloom_unavailable: a PowerLoom tool failed; other"),
  tool: toolInput.optional().describe("The tool that failed, as named (search_web, WebFetch, sql_query)"),
  target: targetInput.describe("What it was aimed at: a host, connection or resource name. Never the text of a search or a URL's query string"),
  saw: sawInput.describe("What happened, as you saw it: the status, the error text, the engines that didn't respond. Never data a tool returned, secrets, or names of customers or patients"),
  workaround: z.enum(FAILURE_WORKAROUNDS).describe("What you did next: other_tool, other_query, continued_without or stopped"),
  instead: insteadInput.optional().describe("In words, what you did instead, e.g. used native WebSearch"),
  impact: z.enum(FAILURE_IMPACTS).describe("How it changes your result: none, weaker_evidence, gap_in_result or blocked. A gap or a block is also named in your result"),
});

type ChatFailureInput = z.infer<typeof input>;

// Failures as they are reported (user decision 2026-10-28). A chat reports only PowerLoom's own tools, that is every tool
// the MCP serves the session (the commands and the agents' readers such as sql_execute and logs_read): its other tools
// are not PowerLoom's to track. A run's agent reports whatever changed what it did (reportRunFailure).
export const reportFailureAction: Action<ChatFailureInput | RunFailureInput, { text: string }> = {
  name: "failure.report",
  description: "Record that a PowerLoom tool failed or the PowerLoom server isn't reachable, once per cause, when a retry didn't fix it and it changed what you did. It only records, so there is no need to ask the user first; say in one line what you reported. Not for a retry that worked, an expected 'not found', or your own tools (web search, shell, editor). The same cause again the same day answers with the first report's id.",
  input,
  inRun: {
    description: `Report a failure that changed what you did, once per cause: a search with no results or engines that didn't respond, a page you couldn't read, a tool error a retry didn't fix, missing access, or a fallback you used. Not for a retry that worked or an expected "not found". Up to ${MAX_REPORTS_PER_RUN} per run.`,
    input: runInput,
  },
  async run(context, input) {
    return context.callingRun ? { ok: true, value: await reportRunFailure(context.db, context.callingRun, input as RunFailureInput) } : reportFromChat(context, input as ChatFailureInput);
  },
};

async function reportFromChat(context: ActionContext, input: ChatFailureInput): Promise<Outcome<{ text: string }>> {
  if (!await isPowerLoomTool(input.tool, context.servedTools)) {
    return { ok: false, error: `${input.tool} isn't a PowerLoom tool: only the tools the PowerLoom MCP serves (ref_read, run_events, sql_execute, …) or '${POWERLOOM_MCP}' are reported here.` };
  }

  const report = { vault: input.vault, origin: "chat" as const, agentId: CHAT_AGENT, actor: context.actor, runId: null, taskId: null, pbiId: input.pbiId ?? null, kind: input.kind, tool: input.tool, target: input.target ?? input.tool, saw: input.saw, workaround: input.workaround, instead: input.instead ?? null, impact: input.impact };
  const { id, repeat } = await reportChatFailure(context.db, report);

  return { ok: true, value: { text: repeat ? `Already reported today as FR-${id}.` : `Recorded as FR-${id}.` } };
}

// The registry holds this command, so it is loaded when a report is made, not when this file is.
async function isPowerLoomTool(name: string, served: ReadonlySet<string> | undefined): Promise<boolean> {
  const { ACTIONS } = await import("./actionRegistry");

  return name === POWERLOOM_MCP || ACTIONS.some((command) => actionToolName(command.name) === name) || served?.has(name) === true;
}
