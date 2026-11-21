import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UsageStore } from "@agenttools/usage";
import { wrapSessionMessage } from "@powerloom/core/src/agentRuns/sessionMessage";
import type { PowerLoomDb } from "@powerloom/db";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadExecutionCoordination } from "@/lib/executionCoordination";
import { runsByTask } from "@/lib/executionRuns";
import type { RunView } from "@/lib/views";
import { ExecutionResultsContent } from "./ExecutionResults";

Object.assign(globalThis, { React });

// The execution page's Results and Coordination as the page draws them: the session rows go through the real execution loader (and core's
// session loader under it) into the real ExecutionResultsContent. The rows stand in for PostgreSQL (the loaders' own tests check the query); the
// tasks take the no-result path, so no result body is read.
const AGENT_COLORS = [{ id: "coordinator" }, { id: "developer", color: "#d97706" }];

function runView(runId: number, agent: string, taskId: string, taskTitle: string): RunView {
  return { runId, agent, taskId, taskTitle, outcome: "success", error: null, resultStatus: null, resultBody: null, resultItemsBody: null, outputs: [], estimate: null, nodeId: null, startedAt: "2026-11-20T09:00:00Z", endedAt: "2026-11-20T09:05:00Z", seconds: 300, taskUrl: `/tasks/${taskId}`, runUrl: `/runs/${runId}` };
}

// The execution's runs, oldest first: RUN-5 and RUN-10 worked on XT-1 (RUN-10, the newest, is the one Results shows), RUN-20 on XT-2.
const RUNS = [runView(5, "coordinator", "XT-1", "Plan the export"), runView(10, "coordinator", "XT-1", "Plan the export"), runView(20, "developer", "XT-2", "Build the export")];

const CUT_OFF_QUESTION = ["Is the cut-off 30 days?", "Check OrderArchiver and the refund rules.", "Message ends here: MESSAGE-TAIL-11"].join("\n");
const CUT_OFF_ANSWER = ["Yes, 30 days.", "", "OrderArchiver keeps an order 30 days after its expiry.", "", "Answer ends here: ANSWER-TAIL-11"].join("\n");
const REFUNDS_QUESTION = ["And for refunds?", "Message ends here: MESSAGE-TAIL-13"].join("\n");
const REFUNDS_ANSWER = ["Refunds keep 60 days.", "", "Answer ends here: ANSWER-TAIL-13"].join("\n");

// One row as the session query returns it: a worker's run under the run that asked, its result already written unless overridden.
function sessionRow(id: number, parentRunId: number, overrides: Record<string, unknown> = {}) {
  return { id, stage: "reviewer", parentRunId, continuesRunId: null, outcome: "success", error: null, input: wrapSessionMessage("coordinator", `Message ${id}`), status: "complete", body: `Answer ${id}.`, ...overrides };
}

// RUN-5 asked a reviewer once; RUN-10 asked a reviewer (11) and a planner (12), then sent the reviewer a next message (13); RUN-20 asked a tester.
const SESSION_ROWS = [
  sessionRow(6, 5, { input: wrapSessionMessage("coordinator", "Is there an archive rule yet?"), body: "Not yet: EARLIER-ANSWER-6" }),
  sessionRow(11, 10, { input: wrapSessionMessage("coordinator", CUT_OFF_QUESTION), body: CUT_OFF_ANSWER }),
  sessionRow(12, 10, { stage: "planner", input: wrapSessionMessage("coordinator", "Plan the export."), body: "Three steps: PLANNER-ANSWER-12" }),
  sessionRow(13, 10, { continuesRunId: 11, input: wrapSessionMessage("coordinator", REFUNDS_QUESTION), status: "partial", body: REFUNDS_ANSWER }),
  sessionRow(21, 20, { stage: "tester", input: wrapSessionMessage("developer", "Test the export."), body: "All green: TESTER-ANSWER-21" }),
];

const usage = { records: async () => [{ runId: "11", costUsd: 0.04 }, { runId: "12", costUsd: 0 }] } as unknown as UsageStore;

function dbReturning(rows: readonly Record<string, unknown>[]): PowerLoomDb {
  const builder = { select: () => builder, from: () => builder, leftJoin: () => builder, where: () => builder, orderBy: async () => rows };

  return builder as unknown as PowerLoomDb;
}

// The page's two sections for these runs, loaded as the page loads them, with the version `chosen` named in the page's address.
async function executionSections(rows: readonly Record<string, unknown>[], runs: readonly RunView[] = RUNS, chosen?: string): Promise<string[]> {
  const coordination = await loadExecutionCoordination(dbReturning(rows), usage, runs);
  const tasks = [...runsByTask(runs)].map(([taskId, taskRuns]) => ({ taskId, runs: taskRuns, sets: [] }));
  const html = renderToStaticMarkup(createElement(ExecutionResultsContent, { executionId: "FX-3", tasks, coordination, chosen, agentColors: AGENT_COLORS }));

  return html.split('<section class="exec-section">').slice(1);
}

function callerCardsOf(coordination: string): string[] {
  return coordination.split('<article class="card run-result"').slice(1);
}

// What a caller card says about the run that asked: its agent's colour, its agent and the run it links to.
function callerOf(card: string): string[] {
  const [, colour = "", agent = "", runId = ""] = card.match(/^ style="--agent-color:([^"]*)"><header class="run-result-head"><code>([^<]*)<\/code><a [^>]*href="\/runs\/(\d+)"[^>]*>RUN-\3<\/a>/) ?? [];

  return [colour, agent, runId];
}

function conversationsOf(card: string): string[] {
  return card.split('<section class="agent-conversation">').slice(1);
}

function runLinksIn(markup: string): number[] {
  return [...markup.matchAll(/href="\/runs\/(\d+)"/g)].map((match) => Number(match[1]));
}

describe("the execution page's Results and Coordination", () => {
  it("shows Results, then Coordination with a card per run that asked, in its agent's colour and linking to its run", async () => {
    const [results = "", coordination = ""] = await executionSections(SESSION_ROWS);

    assert.match(results, /^<h2>Results<\/h2>/);
    assert.match(results, /href="\/tasks\/XT-1">Plan the export<\/a>[\s\S]*href="\/tasks\/XT-2">Build the export<\/a>/);
    assert.match(coordination, /^<h2>Coordination<\/h2>/);
    assert.deepEqual(callerCardsOf(coordination).map(callerOf), [
      ["var(--series-1)", "coordinator", "5"],
      ["var(--series-1)", "coordinator", "10"],
      ["#d97706", "developer", "20"],
    ]);
  });

  it("reads the whole conversation of a run that asked two workers and sent one a next message, in the run page's panel", async () => {
    const [, coordination = ""] = await executionSections(SESSION_ROWS);
    const plan = callerCardsOf(coordination)[1] ?? "";
    const [reviewer = "", planner = ""] = conversationsOf(plan);

    assert.match(plan, /<section class="panel"><h3><span>Agent sessions <small>live<\/small><\/span><\/h3>/);
    assert.deepEqual(conversationsOf(plan).map(runLinksIn), [[11, 13], [12]]);
    assert.match(reviewer, /MESSAGE-TAIL-11[\s\S]*ANSWER-TAIL-11[\s\S]*MESSAGE-TAIL-13[\s\S]*ANSWER-TAIL-13/);
    assert.match(planner, /PLANNER-ANSWER-12/);
    assert.doesNotMatch(coordination, /<details[^>]*\sopen/);
  });

  it("keeps the card of an earlier run of a task whatever version Results shows", async () => {
    const [results = "", coordination = ""] = await executionSections(SESSION_ROWS, RUNS, "run-10");
    const [earlier = ""] = callerCardsOf(coordination);

    assert.match(results, /<a [^>]*class="run-outcome active"[^>]*><span class="dot [^"]*"><\/span>RUN-(<!-- -->)?10<\/a>/);
    assert.deepEqual(callerOf(earlier), ["var(--series-1)", "coordinator", "5"]);
    assert.deepEqual(conversationsOf(earlier).map(runLinksIn), [[6]]);
    assert.match(earlier, /EARLIER-ANSWER-6/);
  });
});
