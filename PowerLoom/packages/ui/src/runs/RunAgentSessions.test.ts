import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UsageStore } from "@agenttools/usage";
import { loadRunAgentSessions } from "@powerloom/core/src/agentRuns/runAgentSessions";
import { wrapSessionMessage } from "@powerloom/core/src/agentRuns/sessionMessage";
import type { PowerLoomDb } from "@powerloom/db";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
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

const usage = { records: async () => [{ runId: "11", costUsd: 0.04 }, { runId: "12", costUsd: 0 }] } as unknown as UsageStore;

function dbReturning(rows: readonly Record<string, unknown>[]): PowerLoomDb {
  const builder = { select: () => builder, from: () => builder, leftJoin: () => builder, where: () => builder, orderBy: async () => rows };

  return builder as unknown as PowerLoomDb;
}

async function runPagePanel(rows: readonly Record<string, unknown>[]): Promise<string> {
  const agentSessions = await loadRunAgentSessions(dbReturning(rows), usage, 10);

  return renderToStaticMarkup(createElement(RunAgentSessions, { agentSessions, hrefs: HREFS }));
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
    const metas = html.match(/<div class="agent-turn-meta">[\s\S]*?<\/div>/g) ?? [];

    assert.equal(metas.length, 3);
    assert.match(metas[0], /href="\/runs\/11"[\s\S]*complete[\s\S]*\$0\.0400/);
    assert.match(metas[1], /href="\/runs\/13"[\s\S]*next message[\s\S]*working…[\s\S]*cost unknown/);
    assert.match(metas[2], /href="\/runs\/12"[\s\S]*complete[\s\S]*\$0\.0000/);
    assert.doesNotMatch(disclosuresOf(html).join(""), /agent-turn-meta/);
  });
});
