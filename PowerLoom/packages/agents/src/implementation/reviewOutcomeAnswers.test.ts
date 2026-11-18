import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { HandoffView } from "@powerloom/core";
import type { ReviewFacts } from "./models/ReviewFacts";
import { implementationBlock } from "./implementationBlock";
import { decideReviewOutcome } from "./reviewOutcome";

const FACTS_HEADING = "### 2. Check the facts and assumptions it rests on";
const DECISION_HEADING = "### 1. Review the plan and decide";

function resolution(decision: string, facts: string, rest = ""): string {
  return `${DECISION_HEADING}\n\n${decision}\n\n${FACTS_HEADING}\n\n${facts}${rest}`;
}

function review(targetResolution: string): HandoffView {
  return {
    id: 1, from: { taskId: "DT-7-001", agent: "planning", runId: 41 }, toKind: "human", toItemId: "HT-7-002", intent: "review", gate: "approve",
    package: { body: "Review the plan.", refs: { results: [], items: [], notes: [] } }, status: "closed", createdAt: new Date(), closedAt: new Date(),
    targetStatus: "done", targetResolution,
  };
}

function outcomeOf(targetResolution: string) {
  const facts: ReviewFacts = { subject: "PBI", reviews: [review(targetResolution)], plan: { version: 2, contentHash: "h1" }, contentHash: "h1", approval: "ask" };

  return decideReviewOutcome(facts);
}

// KI-019: HT-39263-002 was answered `ok` and `ok`; the plan was read as "replan" and implementation built nothing.
describe("decideReviewOutcome and plain approval words (KI-019)", () => {
  it("builds the plan when both answers are ok, the case that handed back to planning", () => {
    assert.deepEqual(outcomeOf(resolution("ok", "ok")), { kind: "approved", reviewId: "HT-7-002", planVersion: 2 });
  });

  it("reads approve, yes and lgtm as approve", () => {
    for (const word of ["approve", "yes", "LGTM", "Approve"]) {
      assert.equal(outcomeOf(resolution(word, "OK")).kind, "approved", word);
    }
  });

  it("hands back to planning only for a changes text", () => {
    const outcome = outcomeOf(resolution("changes: archive after 30 days", "ok"));

    assert.deepEqual(outcome, { kind: "replan", reviewId: "HT-7-002", reason: "HT-7-002 asked for changes", corrections: "changes: archive after 30 days" });
  });

  it("hands the form's Request changes back with the text of its box", () => {
    const outcome = outcomeOf(resolution("Request changes", "OK", "\n\n### 3. What to change (for Request changes)\n\nrename the job"));

    assert.deepEqual(outcome, { kind: "replan", reviewId: "HT-7-002", reason: "HT-7-002 asked for changes", corrections: "rename the job" });
  });

  it("builds the plan for the form's Approve with facts OK", () => {
    assert.equal(outcomeOf(resolution("Approve", "OK")).kind, "approved");
  });

  it("hands an approval back when the form's Correct comes with corrections, and uses the note when the box is empty", () => {
    const boxed = outcomeOf(resolution("Approve", "Correct", "\n\n### 4. What to correct (for Correct)\n\nthe host is the scheduler"));
    const noted = outcomeOf(resolution("Approve", "Correct", "\n\n### Note\n\nthe host is the scheduler"));

    assert.match(boxed.kind === "replan" ? boxed.corrections : "", /^Corrected facts and assumptions: the host is the scheduler/);
    assert.match(noted.kind === "replan" ? noted.corrections : "", /^Corrected facts and assumptions: the host is the scheduler/);
  });

  it("asks the user instead of handing back when the changes say nothing: 'changes: ok' or Request changes with no text", () => {
    for (const decision of ["changes: ok", "Request changes", "changes:"]) {
      const outcome = outcomeOf(resolution(decision, "OK"));

      assert.equal(outcome.kind, "unclear", decision);
      assert.match(outcome.kind === "unclear" ? outcome.reason : "", /HT-7-002 asked for changes but wrote none: its answers don't agree/);
    }
  });

  it("asks the user when the facts are marked Correct and no correction is written", () => {
    const outcome = outcomeOf(resolution("Approve", "Correct"));

    assert.equal(outcome.kind, "unclear");
  });
});

describe("implementationBlock for an unclear review", () => {
  it("tells the agent to ask the person and neither build nor hand back", () => {
    const block = implementationBlock({ outcome: { kind: "unclear", reviewId: "HT-7-002", reason: "HT-7-002 asked for changes but wrote none: its answers don't agree" } } as never);

    assert.match(block, /^<implementation outcome="unclear">/);
    assert.match(block, /Don't build and don't hand back to planning/);
    assert.match(block, /hand_off to `person`, item `question`, intent ask/);
    assert.match(block, /options "Approve the plan" and "Request changes"/);
  });
});
