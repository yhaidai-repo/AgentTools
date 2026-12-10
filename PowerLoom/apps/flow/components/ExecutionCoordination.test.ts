import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UsageStore } from "@agenttools/usage";
import type { TaskCoordinationRecord } from "@powerloom/core";
import type { RunEventsLoader } from "@powerloom/ui";
import { wrapSessionMessage } from "@powerloom/core/src/agentRuns/sessionMessage";
import type { PowerLoomDb } from "@powerloom/db";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadExecutionCoordination } from "@/lib/executionCoordination";
import { runsByTask } from "@/lib/executionRuns";
import type { RunView } from "@/lib/views";
import type { CoordinationWorker } from "@/models/CoordinationWorker";
import { ExecutionResultsContent } from "./ExecutionResults";

Object.assign(globalThis, { React });

// The execution page's Results and Coordination as the page draws them: the session rows go through the real execution loader (and core's
// session loader under it) into the real ExecutionResultsContent. The rows stand in for PostgreSQL (the loaders' own tests check the query); the
// tasks take the no-result path, so no result body is read.
const AGENT_COLORS = [{ id: "coordinator" }, { id: "developer", color: "#d97706" }];

function runView(runId: number, agent: string, taskId: string, taskTitle: string): RunView {
  return { runId, parentRunId: null, askedByRunId: null, isLiveSession: false, agent, taskId, taskTitle, outcome: "success", error: null, resultStatus: null, resultBody: null, resultItemsBody: null, outputs: [], estimate: null, nodeId: null, startedAt: "2026-11-20T09:00:00Z", endedAt: "2026-11-20T09:05:00Z", seconds: 300, taskUrl: `/tasks/${taskId}`, runUrl: `/runs/${runId}` };
}

// The execution's runs, oldest first: RUN-5 and RUN-10 worked on XT-1 (RUN-10, the newest, is the one Results shows), RUN-20 on XT-2.
const PLAN = runView(10, "coordinator", "XT-1", "Plan the export");
const RUNS = [runView(5, "coordinator", "XT-1", "Plan the export"), PLAN, runView(20, "developer", "XT-2", "Build the export")];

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

// A busier execution: RUN-10 held two separate sessions with a reviewer (11 then 13, and 14 then 15) and one with a planner (12); RUN-20 held one
// with a reviewer of its own (21 then 23) and sent a message continuing RUN-10's session (24); RUN-30 asked nobody.
const BUSY_RUNS = [...RUNS, runView(30, "tester", "XT-3", "Test the export")];
const BUSY_ROWS = [
  sessionRow(6, 5),
  sessionRow(11, 10),
  sessionRow(12, 10, { stage: "planner" }),
  sessionRow(13, 10, { continuesRunId: 11 }),
  sessionRow(14, 10),
  sessionRow(15, 10, { continuesRunId: 14 }),
  sessionRow(21, 20),
  sessionRow(23, 20, { continuesRunId: 21 }),
  sessionRow(24, 20, { continuesRunId: 11 }),
];

const usage = { records: async () => [{ runId: "11", costUsd: 0.04 }, { runId: "12", costUsd: 0 }] } as unknown as UsageStore;

function dbReturning(rows: readonly Record<string, unknown>[]): PowerLoomDb {
  const builder = { select: () => builder, from: () => builder, leftJoin: () => builder, where: () => builder, orderBy: async () => rows };

  return builder as unknown as PowerLoomDb;
}

// The page's Results and Coordination for these runs, loaded as the page loads them, with the version `chosen` named in the page's address.
async function executionPage(rows: readonly Record<string, unknown>[], runs: readonly RunView[] = RUNS, chosen?: string, workers: CoordinationWorker[] = [], records: TaskCoordinationRecord[] = [], loadRunEvents?: RunEventsLoader): Promise<string> {
  const coordination = await loadExecutionCoordination(dbReturning(rows), usage, runs);
  const tasks = [...runsByTask(runs)].map(([taskId, taskRuns]) => ({ taskId, runs: taskRuns, sets: [] }));

  return renderToStaticMarkup(createElement(ExecutionResultsContent, { executionId: "FX-3", tasks, workers, records, coordination, chosen, agentColors: AGENT_COLORS, loadRunEvents }));
}

function sectionsOf(html: string): string[] {
  return html.split('<section class="exec-section">').slice(1);
}

async function executionSections(rows: readonly Record<string, unknown>[], runs: readonly RunView[] = RUNS, chosen?: string): Promise<string[]> {
  return sectionsOf(await executionPage(rows, runs, chosen));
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

function workerOf(conversation: string): string {
  return conversation.match(/^<h4 class="agent-conversation-head">([^<]*) <small>/)?.[1] ?? "";
}

function runLinksIn(markup: string): number[] {
  return [...markup.matchAll(/href="\/runs\/(\d+)"/g)].map((match) => Number(match[1]));
}

// Coordination as a reader goes through it: each caller card (colour, agent, run), then each of its conversations (worker, runs of its messages).
function coordinationOutlineOf(coordination: string): unknown[] {
  return callerCardsOf(coordination).map((card) => [...callerOf(card), conversationsOf(card).map((conversation) => [workerOf(conversation), runLinksIn(conversation)])]);
}

// Results as a reader goes through it: each task card's task, its run tabs (the shown run marked) and why it has nothing to read.
function resultsOutlineOf(results: string): string[][] {
  return results.split("<article ").slice(1).map((card) => [taskOf(card), ...runTabsOf(card), card.match(/<div class="faint">([^<]*)<\/div>/)?.[1] ?? ""]);
}

function taskOf(card: string): string {
  return card.match(/<a href="\/tasks\/[^"]*">([^<]*)<\/a>/)?.[1] ?? "";
}

function runTabsOf(card: string): string[] {
  return [...card.matchAll(/<a class="run-outcome( active)?"[^>]*><span class="dot [^"]*"><\/span>(RUN-\d+)<\/a>/g)].map(([, active, label]) => (active ? `${label} shown` : label));
}

// The closed disclosure holding a text: what shows before it opens (its summary) and what opening it shows (its body).
function disclosureWith(markup: string, text: string): { summary: string; body: string } {
  const details = markup.match(/<details class="agent-turn-text">[\s\S]*?<\/details>/g) ?? [];
  const [summary = "", body = ""] = (details.find((disclosure) => disclosure.includes(text)) ?? "").split("</summary>");

  return { summary, body };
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

    assert.match(plan, /<section class="panel"><h3><span>Agent sessions<\/span><\/h3>/);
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

describe("the execution page's Results and Coordination, structure and edges", () => {
  it("lays out both sections whole: every task in Results, and each asking run's conversations kept to their own run and thread", async () => {
    const [results = "", coordination = ""] = await executionSections(BUSY_ROWS, BUSY_RUNS);

    assert.deepEqual(resultsOutlineOf(results), [
      ["Plan the export", "RUN-5", "RUN-10 shown", "No result written."],
      ["Build the export", "RUN-20 shown", "No result written."],
      ["Test the export", "RUN-30 shown", "No result written."],
    ]);
    assert.deepEqual(coordinationOutlineOf(coordination), [
      ["var(--series-1)", "coordinator", "5", [["reviewer", [6]]]],
      ["var(--series-1)", "coordinator", "10", [["reviewer", [11, 13]], ["planner", [12]], ["reviewer", [14, 15]]]],
      ["#d97706", "developer", "20", [["reviewer", [21, 23]], ["reviewer", [24]]]],
    ]);
  });

  it("draws no Coordination when no run asked anybody, and Results as before", async () => {
    const html = await executionPage([]);
    const [results = "", ...others] = sectionsOf(html);

    assert.deepEqual(resultsOutlineOf(results), [
      ["Plan the export", "RUN-5", "RUN-10 shown", "No result written."],
      ["Build the export", "RUN-20 shown", "No result written."],
    ]);
    assert.deepEqual(others, []);
    assert.doesNotMatch(html, /Coordination|Agent sessions|agent-conversation/);
  });

  it("lists each worker with its link and status, and Cancel only on the running one, also before any run asked anybody", async () => {
    const workers: CoordinationWorker[] = [
      { key: "run-11", agent: "reviewer", status: "running", href: "/runs/11", label: "RUN-11", cancel: { kind: "session", runId: 11 } },
      { key: "approval-Q-1", agent: "developer", status: "waiting for approval", href: "/tasks/Q-1", label: "Q-1", cancel: null },
    ];
    const [, coordination = ""] = sectionsOf(await executionPage([], RUNS, undefined, workers));
    const [running = "", waiting = ""] = coordination.split('<li class="agent-turn">').slice(1);

    assert.match(coordination, /^<h2>Coordination<\/h2>/);
    assert.match(running, /<code>reviewer<\/code><a [^>]*href="\/runs\/11">RUN-11<\/a><span class="badge running">running<\/span>[\s\S]*aria-label="Cancel RUN-11"/);
    assert.match(waiting, /<code>developer<\/code><a [^>]*href="\/tasks\/Q-1">Q-1<\/a><span class="badge waits">waiting for approval<\/span>/);
    assert.doesNotMatch(waiting, /<button/);
  });

  it("lists a task's checklist and decisions, linking to the task and the deciding run, also before any run asked anybody", async () => {
    const record = {
      plan: { runId: 10, updatedAt: "2026-11-20T09:04:00Z", items: [{ item: "Check the archive rule", state: "done" as const }, { item: "Plan the export", state: "in-progress" as const }] },
      decisions: [{ what: "The planner plans first", why: "The cut-off is unclear.", assumption: true, runId: 10, at: "2026-11-20T09:03:00Z" }],
    };
    const [, coordination = ""] = sectionsOf(await executionPage([], RUNS, undefined, [], [{ taskId: "XT-1", taskTitle: "Plan the export", record }]));
    const [plan = "", decisions = ""] = conversationsOf(coordination);

    assert.match(coordination, /^<h2>Coordination<\/h2><article class="card"><header class="run-result-head"><a [^>]*href="\/tasks\/XT-1">XT-1<\/a><span class="muted">Plan the export<\/span>/);
    assert.match(plan, /^<h4 class="agent-conversation-head">Plan <small>1 of 2 done<\/small>[\s\S]*dot ok[\s\S]*Check the archive rule[\s\S]*>done<[\s\S]*dot running[\s\S]*Plan the export[\s\S]*>in-progress</);
    assert.match(decisions, /^<h4 class="agent-conversation-head">Decisions <small>1<\/small>[\s\S]*The planner plans first[\s\S]*>assumption<[\s\S]*href="\/runs\/10">RUN-(<!-- -->)?10<\/a>[\s\S]*The cut-off is unclear\./);
  });

  it("draws only Results' first words for an execution with no run yet", async () => {
    assert.equal(await executionPage([], []), '<section class="exec-section"><h2>Results</h2><p class="faint">No run yet.</p></section>');
  });

  it("keeps a long message and a long answer whole under closed details, with the status, the cost and the worker's and the caller's links in view", async () => {
    const message = [...Array.from({ length: 120 }, (_, index) => `Message line ${index + 1}: check the archive rule.`), "Message ends here: LONG-MESSAGE-TAIL"].join("\n");
    const body = ["Archive after 30 days.", "", ...Array.from({ length: 200 }, (_, index) => `- order ${index + 1}: kept 30 days`), "", "Answer ends here: LONG-ANSWER-TAIL"].join("\n");
    const [, coordination = ""] = await executionSections([sessionRow(11, 10, { input: wrapSessionMessage("coordinator", message), body })], [PLAN]);
    const [card = ""] = callerCardsOf(coordination);
    const answer = disclosureWith(card, "LONG-ANSWER-TAIL");
    const opened = disclosureWith(card, "LONG-MESSAGE-TAIL");

    assert.deepEqual(callerOf(card), ["var(--series-1)", "coordinator", "10"]);
    assert.match(card, /<div class="agent-turn-meta">[\s\S]*?href="\/runs\/11"[\s\S]*?complete[\s\S]*?\$0\.0400[\s\S]*?<\/div>/);
    assert.match(answer.summary, /Archive after 30 days\./);
    assert.doesNotMatch(answer.summary, /LONG-ANSWER-TAIL/);
    assert.match(answer.body, /order 200: kept 30 days[\s\S]*LONG-ANSWER-TAIL/);
    assert.match(opened.body, /Message line 120: check the archive rule\.\nMessage ends here: LONG-MESSAGE-TAIL/);
    assert.doesNotMatch(coordination, /<details[^>]*\sopen/);
  });
  it("folds each worker message's own trace under it only when the page can load a run's events", async () => {
    const withTrace = await executionPage(SESSION_ROWS, RUNS, undefined, [], [], async () => []);
    const without = await executionPage(SESSION_ROWS);

    assert.match(withTrace, /agent-turn-label">Trace/);
    assert.doesNotMatch(without, /agent-turn-label">Trace/);
  });
});
