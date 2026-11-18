import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FlowTag, InFlowTags } from "./TaskTags";

const href = (id: string) => `http://127.0.0.1:3120/executions/${id}`;

function inFlow(executionIds: string[], grouped = false): string {
  return renderToStaticMarkup(createElement(InFlowTags, { executionIds, executionHref: href, grouped }));
}

// A PBI shows the flow executions that have tasks on it (AA stage 2): Management's pipeline ignores them, the chip says where they are.
describe("the In flow chips of a PBI", () => {
  it("show nothing for a PBI without flow tasks", () => {
    assert.equal(inFlow([]), "");
    assert.equal(inFlow([], true), "");
  });

  it("link one execution to the Flow app", () => {
    const html = inFlow(["FX-001"]);

    assert.match(html, /^<a href="http:\/\/127\.0\.0\.1:3120\/executions\/FX-001" class="kind-tag kind-flow"/);
    assert.match(html, />In flow FX-001<\/a>$/);
    assert.match(html, /title="Flow execution FX-001"/);
  });

  it("show one chip for each of several executions on the PBI's page", () => {
    const html = inFlow(["FX-001", "FX-002"]);

    assert.equal((html.match(/kind-flow/g) ?? []).length, 2);
    assert.match(html, />In flow FX-002<\/a>/);
  });

  it("fold several executions into one chip with the ids on hover in the lists", () => {
    const html = inFlow(["FX-001", "FX-002"], true);

    assert.match(html, /^<span class="kind-tag kind-flow" title="FX-001, FX-002">In 2 flows<\/span>$/);
    assert.doesNotMatch(html, /<a /);
  });

  it("keep the link for a single execution in the lists too", () => {
    assert.match(inFlow(["FX-001"], true), />In flow FX-001<\/a>/);
  });

  // The installer leaves the Flow address empty when Flow is not installed: there is no execution page to link to.
  it("show nothing when there is no Flow app to link to", () => {
    const none = (executionIds: string[], grouped: boolean) => renderToStaticMarkup(createElement(InFlowTags, { executionIds, executionHref: () => "", grouped }));

    assert.equal(none(["FX-001"], false), "");
    assert.equal(none(["FX-001", "FX-002"], false), "");
    assert.equal(none(["FX-001", "FX-002"], true), "");
  });
});

describe("the flow tag of a task", () => {
  it("links the execution", () => {
    const html = renderToStaticMarkup(createElement(FlowTag, { item: { flowExecutionId: "FX-001", data: { flowNodeId: "plan" } }, executionHref: href }));

    assert.match(html, /href="http:\/\/127\.0\.0\.1:3120\/executions\/FX-001"/);
    assert.match(html, />flow FX-001<\/a>$/);
    assert.match(html, /title="Flow execution FX-001, node plan: open it in PowerLoom Flow"/);
  });

  it("is absent when there is no Flow app to link to", () => {
    assert.equal(renderToStaticMarkup(createElement(FlowTag, { item: { flowExecutionId: "FX-001", data: { flowNodeId: "plan" } }, executionHref: () => "" })), "");
  });

  it("is absent on a task outside a flow", () => {
    assert.equal(renderToStaticMarkup(createElement(FlowTag, { item: { flowExecutionId: null, data: {} }, executionHref: href })), "");
  });
});
