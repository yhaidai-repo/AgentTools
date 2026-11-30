import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UsageStore } from "@agenttools/usage";
import { loadRunAgentSessions } from "@powerloom/core/src/agentRuns/runAgentSessions";
import { wrapSessionMessage } from "@powerloom/core/src/agentRuns/sessionMessage";
import type { PowerLoomDb } from "@powerloom/db";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as ui from "../index";
import { RunAgentSessions } from "./RunAgentSessions";

// The run page's read path to its markup: the rows the session query returns go through the real loader into the shared
// panel. The rows stand in for PostgreSQL (the loader's own tests cover the query); nothing here claims a database.
const HREFS = { run: (id: number) => `/runs/${id}`, task: () => "/tasks/XT-1", pbi: () => "/pbis/1" };

const CUT_OFF_QUESTION = ["Is the cut-off 30 days?", "Check OrderArchiver and the refund rules.", "Quote the line you rely on.", "Message ends here: MESSAGE-TAIL-11"].join("\n");
const CUT_OFF_ANSWER = ["Yes, 30 days.", "", "OrderArchiver keeps an order 30 days after its expiry.", "", "- refunds: 60 days", "- disputes: 90 days", "", "Answer ends here: ANSWER-TAIL-11"].join("\n");

// Run 10 asked a reviewer (11), then a planner (12), then sent the reviewer a next message (13) that is still working.
const TWO_WORKERS_AND_A_FOLLOW_UP = [
  { id: 11, stage: "reviewer", parentRunId: 10, continuesRunId: null, outcome: "success", error: null, input: wrapSessionMessage("coordinator", CUT_OFF_QUESTION), status: "complete", body: CUT_OFF_ANSWER },
  { id: 12, stage: "planner", parentRunId: 10, continuesRunId: null, outcome: "success", error: null, input: wrapSessionMessage("coordinator", "Plan the export."), status: "complete", body: "Three steps.\n\n1. Read\n2. Map\n3. Write" },
  { id: 13, stage: "reviewer", parentRunId: 10, continuesRunId: 11, outcome: "running", error: null, input: wrapSessionMessage("coordinator", "And for refunds?"), status: null, body: null },
];

function usageOf(costs: Record<string, number>): UsageStore {
  return { records: async () => Object.entries(costs).map(([runId, costUsd]) => ({ runId, costUsd })) } as unknown as UsageStore;
}

const usage = usageOf({ "11": 0.04, "12": 0 });

function dbReturning(rows: readonly Record<string, unknown>[]): PowerLoomDb {
  const builder = { select: () => builder, from: () => builder, leftJoin: () => builder, where: () => builder, orderBy: async () => rows };

  return builder as unknown as PowerLoomDb;
}

// One row as the session query returns it: a worker's run under the run that asked, its result already written unless overridden.
function sessionRow(id: number, parentRunId: number, overrides: Record<string, unknown> = {}) {
  return { id, stage: "reviewer", model: null, startedAt: new Date("2026-11-29T18:17:40Z"), endedAt: null, parentRunId, continuesRunId: null, outcome: "success", error: null, input: wrapSessionMessage("coordinator", `Message ${id}`), status: "complete", body: `Answer ${id}.`, ...overrides };
}

async function runPagePanel(rows: readonly Record<string, unknown>[], callerRunIds: number | readonly number[] = 10, costs: UsageStore = usage, loadRunEvents?: () => Promise<[]>, isLive = false, sharedError: string | null = null): Promise<string> {
  const agentSessions = await loadRunAgentSessions(dbReturning(rows), costs, callerRunIds);

  return renderToStaticMarkup(createElement(RunAgentSessions, { agentSessions, hrefs: HREFS, loadRunEvents, isLive, sharedError }));
}

function metasOf(html: string): string[] {
  return html.match(/<div class="agent-turn-meta">[\s\S]*?<\/div>/g) ?? [];
}

function runLinksIn(markup: string): number[] {
  return [...markup.matchAll(/href="\/runs\/(\d+)"/g)].map((match) => Number(match[1]));
}

function disclosuresOf(html: string): string[] {
  return html.match(/<details class="agent-turn-text">[\s\S]*?<\/details>/g) ?? [];
}

// The closed disclosure holding a text: what shows before it opens (its summary) and what opening it shows (its body).
function disclosureWith(html: string, text: string): { summary: string; body: string } {
  const [summary = "", body = ""] = (disclosuresOf(html).find((details) => details.includes(text)) ?? "").split("</summary>");

  return { summary, body };
}

describe("RunAgentSessions on the run page", () => {
  it("reads two workers and a follow-up as two conversations, oldest first, the follow-up under the conversation it continues", async () => {
    const conversations = (await runPagePanel(TWO_WORKERS_AND_A_FOLLOW_UP)).split('<section class="agent-conversation">').slice(1);

    assert.equal(conversations.length, 2);
    assert.match(conversations[0], /href="\/runs\/11"[\s\S]*href="\/runs\/13"/);
    assert.doesNotMatch(conversations[0], /href="\/runs\/12"/);
    assert.match(conversations[1], /href="\/runs\/12"/);
  });

  it("keeps the answer's first line as its summary while the whole message and answer wait, closed, under it", async () => {
    const [first] = await loadRunAgentSessions(dbReturning(TWO_WORKERS_AND_A_FOLLOW_UP), usage, 10);
    const html = await runPagePanel(TWO_WORKERS_AND_A_FOLLOW_UP);
    const answer = disclosureWith(html, "ANSWER-TAIL-11");
    const message = disclosureWith(html, "MESSAGE-TAIL-11");

    assert.equal(first.answer, "Yes, 30 days.");
    assert.match(answer.summary, /Answer[\s\S]*Yes, 30 days\./);
    assert.match(answer.body, /refunds: 60 days[\s\S]*ANSWER-TAIL-11/);
    assert.match(message.body, /Is the cut-off 30 days\?\nCheck OrderArchiver and the refund rules\.\nQuote the line you rely on\.\nMessage ends here: MESSAGE-TAIL-11/);
    assert.doesNotMatch(html, /<details[^>]*\sopen/);
  });

  it("shows each message's status, cost and worker-run link outside its closed text", async () => {
    const html = await runPagePanel(TWO_WORKERS_AND_A_FOLLOW_UP);
    const metas = metasOf(html);

    assert.equal(metas.length, 3);
    assert.match(metas[0], /href="\/runs\/11"[\s\S]*complete[\s\S]*\$0\.0400/);
    assert.match(metas[1], /href="\/runs\/13"[\s\S]*next message[\s\S]*working…[\s\S]*cost unknown/);
    assert.match(metas[2], /href="\/runs\/12"[\s\S]*complete[\s\S]*\$0\.0000/);
    assert.doesNotMatch(disclosuresOf(html).join(""), /agent-turn-meta/);
  });
});

describe("RunAgentSessions facts and trace", () => {
  it("shows the worker's model, when it started and how long it worked beside its status", async () => {
    const worked = sessionRow(11, 10, { model: "claude-opus-5-5", endedAt: new Date("2026-11-29T18:17:58Z") });
    const [meta] = metasOf(await runPagePanel([worked]));

    assert.match(meta, /complete[\s\S]*Claude Opus 5\.5[\s\S]*<time[\s\S]*18s[\s\S]*\$0\.0400/);
  });

  it("leaves out the duration while the worker still works and the model while it is unknown", async () => {
    const [meta] = metasOf(await runPagePanel([sessionRow(31, 10, { outcome: "running", status: null, body: null })]));

    assert.match(meta, /<time/);
    assert.doesNotMatch(meta, /\d+s<\/span>|Claude/);
  });

  it("folds each message's trace under it only where the app loads a run's events", async () => {
    const withTrace = await runPagePanel(TWO_WORKERS_AND_A_FOLLOW_UP, 10, usage, async () => []);
    const without = await runPagePanel(TWO_WORKERS_AND_A_FOLLOW_UP);

    assert.equal(withTrace.match(/agent-turn-label">Trace/g)?.length, 3);
    assert.doesNotMatch(without, /agent-turn-label">Trace/);
    assert.doesNotMatch(withTrace, /<details[^>]*\sopen/);
  });
});

describe("RunAgentSessions, the panel the run and execution pages share", () => {
  it("is what @powerloom/ui exports: the same function the run page renders", () => {
    assert.equal(ui.RunAgentSessions, RunAgentSessions);
  });

  it("renders nothing for a run that asked nobody", async () => {
    assert.equal(await runPagePanel([]), "");
  });

  it("keeps two conversations with the same worker apart, and a message continuing another run's session in a thread of its own", async () => {
    const rows = [sessionRow(11, 10), sessionRow(12, 10), sessionRow(13, 10, { continuesRunId: 12 }), sessionRow(21, 20, { continuesRunId: 11 })];
    const conversations = (await runPagePanel(rows, [10, 20])).split('<section class="agent-conversation">').slice(1);

    assert.deepEqual(conversations.map(runLinksIn), [[11], [12, 13], [21]]);
    assert.match(conversations[1], /<h4 class="agent-conversation-head">reviewer <small>2 messages<\/small><\/h4>/);
  });

  it("tells a pending, a failed and an empty answer apart, and an unknown cost from a free one", async () => {
    const rows = [
      sessionRow(31, 10, { outcome: "running", status: null, body: null }),
      sessionRow(32, 10, { stage: "planner", outcome: "failed", error: "the provider refused", status: null, body: null }),
      sessionRow(33, 10, { stage: "tester", body: "" }),
    ];
    const html = await runPagePanel(rows, 10, usageOf({ "32": 0.0123, "33": 0 }));
    const metas = metasOf(html);

    assert.match(metas[0], /dot running[\s\S]*href="\/runs\/31"[\s\S]*working…[\s\S]*cost unknown/);
    assert.match(metas[1], /dot error[\s\S]*href="\/runs\/32"[\s\S]*failed[\s\S]*the provider refused[\s\S]*\$0\.0123/);
    assert.match(metas[2], /dot ok[\s\S]*href="\/runs\/33"[\s\S]*complete[\s\S]*empty answer[\s\S]*\$0\.0000/);
    assert.doesNotMatch(html, /agent-turn-label">Answer/);
  });

  it("says live only while the run that asked still runs", async () => {
    const rows = [sessionRow(11, 10)];

    assert.match(await runPagePanel(rows, 10, usage, undefined, true), /Agent sessions <small>live<\/small>/);
    assert.doesNotMatch(await runPagePanel(rows), /live/);
  });

  it("shows when a worker started as a local date and time, not a bare clock time", async () => {
    const html = await runPagePanel([sessionRow(11, 10)]);

    assert.match(html, /<time dateTime="2026-11-29T18:17:40.000Z"[^>]*>2026-11-29 18:17 UTC<\/time>/);
  });

  it("shows script-like message and answer text as text, never as markup", async () => {
    const body = ['Done <img src=x onerror="alert(1)">', "", '<script>alert("answer")</script>'].join("\n");
    const html = await runPagePanel([sessionRow(11, 10, { input: wrapSessionMessage("coordinator", '<script>alert("message")</script>'), body })]);

    assert.doesNotMatch(html, /<script|<img/i);
    assert.match(html, /&lt;script&gt;alert\(&quot;message&quot;\)&lt;\/script&gt;/);
    assert.match(html, /&lt;script&gt;alert\(&quot;answer&quot;\)&lt;\/script&gt;/);
  });

  it("keeps a long message and a long answer whole under closed details, in the run page's section structure", async () => {
    const message = [...Array.from({ length: 120 }, (_, index) => `Message line ${index + 1}: check the archive rule.`), "Message ends here: LONG-MESSAGE-TAIL"].join("\n");
    const body = ["Archive after 30 days.", "", ...Array.from({ length: 200 }, (_, index) => `- order ${index + 1}: kept 30 days`), "", "Answer ends here: LONG-ANSWER-TAIL"].join("\n");
    const html = await runPagePanel([sessionRow(11, 10, { input: wrapSessionMessage("coordinator", message), body })], 10, usageOf({ "11": 0.5 }));
    const answer = disclosureWith(html, "LONG-ANSWER-TAIL");
    const opened = disclosureWith(html, "LONG-MESSAGE-TAIL");
    const sectionStart = '<section class="panel"><h3><span>Agent sessions</span></h3><div class="panel-body"><section class="agent-conversation"><h4 class="agent-conversation-head">reviewer <small>1 message</small></h4><ol class="agent-turns"><li class="agent-turn"><div class="agent-turn-meta">';

    assert.equal(html.slice(0, sectionStart.length), sectionStart);
    assert.match(answer.summary, /Archive after 30 days\./);
    assert.doesNotMatch(answer.summary, /LONG-ANSWER-TAIL/);
    assert.match(answer.body, /order 200: kept 30 days[\s\S]*LONG-ANSWER-TAIL/);
    assert.match(opened.body, /Message line 120: check the archive rule\.\nMessage ends here: LONG-MESSAGE-TAIL/);
    assert.doesNotMatch(html, /<details[^>]*\sopen/);
  });
});

describe("a worker's error on the run page", () => {
  const STOPPED = [sessionRow(11, 10, { outcome: "aborted", error: "Stopped in PowerLoom", status: null, body: null })];

  it("is shown on the worker's row when the page says nothing of it", async () => {
    assert.match(await runPagePanel(STOPPED), /agent-turn-error">Stopped in PowerLoom</);
  });

  it("is not repeated when the page already says the same about how its run ended", async () => {
    assert.doesNotMatch(await runPagePanel(STOPPED, 10, usage, undefined, false, "Stopped in PowerLoom"), /agent-turn-error/);
  });
});
