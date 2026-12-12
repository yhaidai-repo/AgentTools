import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AgentBlockStep } from "@/models/AgentBlockStep";
import type { HumanBlockStep } from "@/models/HumanBlockStep";
import { AgentStepRow } from "./AgentStepRow";
import { HumanStepRow } from "./HumanStepRow";
import { renderWithRouter } from "./renderWithRouter";

Object.assign(globalThis, { React });

function human(changes: Partial<HumanBlockStep> = {}): HumanBlockStep {
  return { type: "human", kind: "question", key: "Q-1", taskId: "Q-1", title: "Which plan?", status: "open", bucket: "you", updatedAt: "2026-12-10T08:00:00.000Z", ...changes };
}

function agent(changes: Partial<AgentBlockStep> = {}): AgentBlockStep {
  return { type: "agent", key: "refine", number: 1, taskId: "RT-1", taskTitle: "Refine it", isTaskDeleted: false, agentLabel: "Refinement", color: "#fff", status: "blocked", bucket: "open", runs: [], updatedAt: null, heldReasons: [], ...changes };
}

const drawn = (step: HumanBlockStep) => renderWithRouter(createElement(HumanStepRow, { step, panel: null }));

describe("a fact to confirm", () => {
  it("reads Fact to confirm, doesn't block and to confirm, never waits for you", () => {
    const html = drawn(human({ kind: "fact" }));

    assert.match(html, /Fact to confirm/);
    assert.match(html, /doesn&#x27;t block/);
    assert.match(html, />to confirm</);
    assert.doesNotMatch(html, /waits for you/);
    assert.doesNotMatch(html, /blocks this flow/);
  });

  it("reads as the row of an item that waits for you once it is a question", () => {
    const html = drawn(human());

    assert.match(html, /waits for you/);
    assert.match(html, />for you</);
  });
});

describe("a hand-off the Coordinator decides", () => {
  it("reads Coordinator decides, doesn't need you and with the Coordinator, never waits for you", () => {
    const html = drawn(human({ kind: "handoff" }));

    assert.match(html, /Coordinator decides/);
    assert.match(html, /doesn&#x27;t need you/);
    assert.match(html, />with the Coordinator</);
    assert.doesNotMatch(html, /waits for you/);
    assert.doesNotMatch(html, /blocks this flow/);
    assert.doesNotMatch(html, /task-step human handoff waits/);
  });
});

describe("a row the flow waits for", () => {
  it("says it blocks the flow", () => {
    assert.match(drawn(human({ blocking: true })), /blocks this flow/);
  });

  it("is not marked once it is answered", () => {
    const html = drawn(human({ blocking: true, bucket: "done", status: "answered" }));

    assert.doesNotMatch(html, /blocks this flow/);
    assert.match(html, />yours</);
  });
});

describe("why a step is held", () => {
  it("shows the reasons on a line of their own, once", () => {
    const html = renderToStaticMarkup(createElement(AgentStepRow, { step: agent({ heldReasons: ["Budget exceeded: $5.95 of $5.00"] }) }));

    assert.match(html, /<span class="step-held">Budget exceeded: \$5\.95 of \$5\.00<\/span>/);
  });

  it("shows no line for a step that is not held", () => {
    assert.doesNotMatch(renderToStaticMarkup(createElement(AgentStepRow, { step: agent() })), /step-held/);
  });
});

describe("a deadlock hold", () => {
  const deadlock = "Deadlock: RT-1 waits for RT-2, and RT-2 waits for RT-1";
  const drawnStep = (heldReasons: string[]) => renderWithRouter(createElement(AgentStepRow, { step: agent({ heldReasons }), pbiId: 7 }));

  it("offers to remove the dependency and to delete the other task", () => {
    const html = drawnStep([deadlock]);

    assert.match(html, /Deadlock: RT-1 waits for RT-2, and RT-2 waits for RT-1/);
    assert.match(html, />Remove dependency</);
    assert.match(html, />Delete RT-2</);
  });

  it("offers nothing for any other hold", () => {
    const html = drawnStep(["Waiting for RT-2", "Budget exceeded: $5.95 of $5.00"]);

    assert.doesNotMatch(html, /Remove dependency/);
    assert.doesNotMatch(html, /Delete /);
  });
});
