import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ItemDetail } from "@powerloom/core/src/models/ItemDetail";
import { TaskEstimateSection } from "./TaskEstimateSection";

const estimate = { id: 2, taskId: "RT-001", runId: 41, agent: "better-refinement", humanHours: "8", agentHours: "2", userHours: null, stages: null, complexity: 3, confidence: "medium", basis: "The export also needs a header", createdAt: new Date() } as NonNullable<ItemDetail["estimate"]>;

describe("TaskEstimateSection", () => {
  it("shows both values, who gave them and why", () => {
    const html = renderToStaticMarkup(createElement(TaskEstimateSection, { estimate }));

    assert.match(html, /Estimate · better-refinement/);
    assert.match(html, /8 h human/);
    assert.match(html, /2 h agent/);
    assert.match(html, /complexity 3\/5/);
    assert.match(html, /Basis: The export also needs a header/);
  });

  it("lists the stages and the user's hours of an estimate with stages", () => {
    const staged = { ...estimate, userHours: "0.5", stages: [{ stage: "implement", agentHours: 2, userHours: 0.5 }] };

    const html = renderToStaticMarkup(createElement(TaskEstimateSection, { estimate: staged }));

    assert.match(html, /0\.5 h you/);
    assert.match(html, /<li>implement: 2 h agent \/ 0\.5 h you<\/li>/);
  });

  it("shows nothing for a task nobody estimated", () => {
    assert.equal(renderToStaticMarkup(createElement(TaskEstimateSection, { estimate: null })), "");
  });
});
