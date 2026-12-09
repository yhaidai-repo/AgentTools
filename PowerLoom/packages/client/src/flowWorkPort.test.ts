import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowDefinition } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";
import { flowWorkPort } from "./flowWorkPort";

const at = { x: 0, y: 0 };

const definition: FlowDefinition = {
  nodes: [
    { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", position: at },
    { id: "build", type: "agent", agent: "builder", kind: "implement", title: "Build", approval: "auto", position: at },
  ],
  edges: [{ id: "e2", from: "plan", to: "build", kind: "required" }],
  approval: "ask",
};

// Stage 3b: a definition saved by an earlier version: the entry (the Coordinator) last on the canvas, two edges with their own call
// settings and one without any.
const orchestrated: FlowDefinition = {
  kind: "orchestrated",
  nodes: [
    { id: "build", type: "agent", agent: "builder", kind: "implement", title: "Build", position: at },
    { id: "review", type: "agent", agent: "reviewer", kind: "review", title: "Review", position: at },
    { id: "coordinate", type: "agent", agent: "coordinator", kind: "coordination", title: "Coordinate", entry: true, position: at },
  ],
  edges: [
    { id: "e1", from: "coordinate", to: "build", kind: "optional", maxCalls: 1, mode: "live" },
    { id: "e2", from: "coordinate", to: "review", kind: "optional", maxCalls: 7, mode: "task" },
    { id: "e3", from: "coordinate", to: "review", kind: "optional" },
  ],
  approval: "auto",
};

// A PowerLoom that saves what it is sent, as the API does (it answers with the definition it stored).
function echoing(sent: { body?: any }): PowerLoomClient {
  return {
    PUT: async (_url: string, options: { body: any }) => {
      sent.body = options.body;

      return { data: { id: "FL-1", vault: "work", name: "Flow", version: 1, definition: options.body.definition, createdAt: "2026-11-07T10:00:00Z", updatedAt: "2026-11-07T10:00:00Z" } };
    },
  } as unknown as PowerLoomClient;
}

// The definition as PowerLoom stores it and answers with it: JSON without null (FlowJson), so a value left out stays out.
function stored(definition: unknown): unknown {
  return JSON.parse(JSON.stringify(definition, (_key, value) => (value === null ? undefined : value)));
}

// A PowerLoom that saves what it is sent and answers with the definition as it stored it.
function storing(sent: { body?: any }): PowerLoomClient {
  return {
    PUT: async (_url: string, options: { body: any }) => {
      sent.body = options.body;

      return { data: { id: "FL-1", vault: "work", name: "Flow", version: 1, definition: stored(options.body.definition), createdAt: "2026-11-07T10:00:00Z", updatedAt: "2026-11-07T10:00:00Z" } };
    },
  } as unknown as PowerLoomClient;
}

// A PowerLoom that starts an execution and answers with its view: the definition is the snapshot it stored.
function running(snapshot: unknown): PowerLoomClient {
  return {
    POST: async () => ({ data: { id: "FX-1", flowId: "FL-1", flowVersion: 3, vault: "work", targetKind: "task", pbiId: null, itemId: "T-1", status: "running", error: null, startedAt: "2026-11-25T10:00:00Z", finishedAt: null, definition: snapshot, steps: [], loops: [] } }),
  } as unknown as PowerLoomClient;
}

describe("flowWorkPort.saveFlow", () => {
  it("sends the flow's approval mode and a node's own, and reads them back", async () => {
    const sent: { body?: any } = {};

    const saved = await flowWorkPort(echoing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition });

    assert.deepEqual([sent.body.definition.approval, sent.body.definition.nodes[0].approval, sent.body.definition.nodes[1].approval], ["ask", null, "auto"]);
    assert.equal(saved.ok, true);
    assert.deepEqual(saved.ok ? saved.value.definition : null, definition);
  });

  it("sends the Schedule trigger with its cron alone and reads it back; any other save sends none", async () => {
    const sent: { body?: any } = {};
    const scheduling = { PUT: async (_url: string, options: { body: any }) => (sent.body = options.body, { data: { id: "FL-1", vault: "work", name: "Flow", version: 1, definition: options.body.definition, trigger: options.body.trigger, schedule: options.body.schedule, createdAt: "2026-11-29T10:00:00Z", updatedAt: "2026-11-29T10:00:00Z" } }) } as unknown as PowerLoomClient;
    const schedule = { cron: "0 9 * * 1-5" };

    const saved = await flowWorkPort(scheduling).saveFlow({ id: null, vault: "work", name: "Flow", definition, trigger: "schedule", schedule });

    assert.deepEqual([sent.body.trigger, sent.body.schedule], ["schedule", schedule]);
    assert.deepEqual(saved.ok ? [saved.value.trigger, saved.value.schedule] : null, ["schedule", schedule]);

    await flowWorkPort(echoing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition });

    assert.equal(sent.body.schedule, null);
  });

  it("sends the New mail filter with its mailbox, sender, subject and DMARC choice and reads all four back", async () => {
    const sent: { body?: any } = {};
    const mailing = { PUT: async (_url: string, options: { body: any }) => (sent.body = options.body, { data: { id: "FL-1", vault: "work", name: "Flow", version: 1, definition: options.body.definition, trigger: options.body.trigger, triggerFilter: options.body.triggerFilter, createdAt: "2026-12-01T10:00:00Z", updatedAt: "2026-12-01T10:00:00Z" } }) } as unknown as PowerLoomClient;
    const triggerFilter = { mailbox: "mbx-347f2a19", sender: "vendor.test", subject: "[PowerLoom report]", requireDmarcPass: true };

    const saved = await flowWorkPort(mailing).saveFlow({ id: "FL-1", vault: "work", name: "Flow", definition, trigger: "mail.new", triggerFilter });

    assert.deepEqual(sent.body.triggerFilter, triggerFilter);
    assert.deepEqual(saved.ok ? saved.value.triggerFilter : null, triggerFilter);

    await flowWorkPort(echoing(sent)).saveFlow({ id: "FL-1", vault: "work", name: "Flow", definition });

    assert.equal(sent.body.triggerFilter, null);
  });

  it("sends a loop's maximum with the definition and reads the loops back; a flow without loops sends none", async () => {
    const sent: { body?: any } = {};
    const looping: FlowDefinition = { ...definition, edges: [...definition.edges, { id: "e3", from: "build", to: "plan", kind: "optional" }], loops: [{ closingEdge: "e3", max: 5 }] };
    const saved = await flowWorkPort(echoing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition: looping });

    assert.deepEqual(sent.body.definition.loops, [{ closingEdge: "e3", max: 5, nodes: null, entry: null }]);
    assert.deepEqual(saved.ok ? saved.value.definition.loops : null, [{ closingEdge: "e3", max: 5 }]);

    await flowWorkPort(echoing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition });

    assert.equal(sent.body.definition.loops, null);
  });

  it("leaves a mode out when the flow sets none, instead of inventing one", async () => {
    const sent: { body?: any } = {};
    const { approval: _flowMode, ...unset } = definition;
    const saved = await flowWorkPort(echoing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition: { ...unset, nodes: definition.nodes } });

    assert.equal(sent.body.definition.approval, null);
    assert.equal(saved.ok && "approval" in saved.value.definition, false);
  });

  it("sends an orchestrated flow's kind, its entry and the call settings its edges were saved with, and reads them back as they were", async () => {
    const sent: { body?: any } = {};
    const saved = await flowWorkPort(echoing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition: orchestrated });

    assert.equal(sent.body.definition.kind, "orchestrated");
    assert.deepEqual(sent.body.definition.nodes.map((node: { entry: unknown }) => node.entry), [null, null, true]);
    assert.deepEqual(sent.body.definition.edges.map((edge: { id: string; maxCalls: unknown; mode: unknown }) => [edge.id, edge.maxCalls, edge.mode]), [["e1", 1, "live"], ["e2", 7, "task"], ["e3", null, null]]);
    assert.deepEqual(saved.ok ? saved.value.definition : null, orchestrated);
  });

  it("sends no kind, entry or call settings for a flow that has none, and reads none back", async () => {
    const sent: { body?: any } = {};
    const saved = await flowWorkPort(echoing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition });

    assert.equal(sent.body.definition.kind, null);
    assert.deepEqual(sent.body.definition.nodes.map((node: { entry: unknown }) => node.entry), [null, null]);
    assert.deepEqual(sent.body.definition.edges.map((edge: { maxCalls: unknown; mode: unknown }) => [edge.maxCalls, edge.mode]), [[null, null]]);
    assert.equal(saved.ok && "kind" in saved.value.definition, false);
    assert.deepEqual(saved.ok ? saved.value.definition : null, definition);
  });

  it("neither sends nor reads back an approval an edge was saved with", async () => {
    const earlier = { ...orchestrated, edges: orchestrated.edges.map((edge) => ({ ...edge, approval: "ask" })) } as FlowDefinition;
    const sent: { body?: any } = {};
    const saved = await flowWorkPort(storing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition: earlier });

    assert.equal(sent.body.definition.edges.some((edge: object) => "approval" in edge), false);
    assert.deepEqual(saved.ok ? saved.value.definition : null, orchestrated);
  });

  it("keeps every edge apart through two saves and two reads of what PowerLoom stored, and writes nothing in", async () => {
    const repeated: FlowDefinition = { ...orchestrated, edges: [...orchestrated.edges, { id: "e4", from: "coordinate", to: "build", kind: "optional", maxCalls: 7, mode: "task" }] };
    const sent: { body?: any } = {};
    const first = await flowWorkPort(storing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition: repeated });
    const firstBody = sent.body.definition;
    const second = await flowWorkPort(storing(sent)).saveFlow({ id: "FL-1", vault: "work", name: "Flow", definition: first.ok ? first.value.definition : orchestrated });

    assert.deepEqual(first.ok ? first.value.definition : null, repeated);
    assert.deepEqual(second.ok ? second.value.definition : null, repeated);
    assert.deepEqual(sent.body.definition, firstBody);
    assert.deepEqual(sent.body.definition.edges.map((edge: { id: string }) => edge.id), ["e1", "e2", "e3", "e4"]);
  });
});

describe("flowWorkPort.runFlow", () => {
  it("reads an execution's snapshot with its kind, entry and call settings, and one saved before kinds without any", async () => {
    const coordinated = await flowWorkPort(running(stored(orchestrated))).runFlow("FL-1", "work", { kind: "task", itemId: "T-1" });
    const legacy = await flowWorkPort(running(stored(definition))).runFlow("FL-1", "work", { kind: "task", itemId: "T-1" });

    assert.deepEqual(coordinated.ok ? coordinated.value.definition : null, orchestrated);
    assert.deepEqual(legacy.ok ? legacy.value.definition : null, definition);
    assert.equal(legacy.ok && "kind" in legacy.value.definition, false);
  });
});

describe("flowWorkPort.deleteFlow, moveFlow and cancelFlowExecution", () => {
  it("send the vault, so PowerLoom refuses an id of another vault", async () => {
    const sent: { url: string; options: any }[] = [];
    const refusing = (method: string) => async (url: string, options: unknown) => (sent.push({ url: `${method} ${url}`, options }), { error: { detail: "gone" }, response: { status: 404 } });
    const client = { DELETE: refusing("DELETE"), PUT: refusing("PUT"), POST: refusing("POST") } as unknown as PowerLoomClient;
    const port = flowWorkPort(client);

    await port.deleteFlow("FL-1", "work");
    await port.moveFlow("FL-1", "work", at);
    await port.cancelFlowExecution("FX-1", "work");

    assert.deepEqual(sent.map((call) => call.url), ["DELETE /api/flows/{id}", "PUT /api/flows/{id}/position", "POST /api/flow-executions/{id}/cancel"]);
    assert.deepEqual(sent[0].options.params.query, { vault: "work" });
    assert.equal(sent[1].options.body.vault, "work");
    assert.equal(sent[2].options.body.vault, "work");
  });
});
