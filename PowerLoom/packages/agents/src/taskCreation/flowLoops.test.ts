import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowDefinition } from "@powerloom/core";
import { ReadLog } from "../evidence/ReadLog";
import { createHandOffTool } from "../handoff/handOffTool";
import type { DuplicateGuard } from "../DuplicateGuard";
import { commitCreatedTasks } from "./commitCreatedTasks";
import { fakeFlowDb } from "./fakeFlowDb";
import { loopRefusalOf } from "./flowCalls";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCommitContext } from "./models/TaskCommitContext";

const at = { x: 0, y: 0 };

// develop → review (required); review → develop (optional, goes another round); review → release (optional, after the loop). Three rounds.
const definition: FlowDefinition = {
  nodes: [
    { id: "develop", type: "agent", agent: "dev", kind: "develop", title: "Develop", position: at },
    { id: "review", type: "agent", agent: "rev", kind: "code-review", title: "Review", position: at },
    { id: "release", type: "agent", agent: "rel", kind: "release", title: "Release", position: at },
  ],
  edges: [
    { id: "e1", from: "develop", to: "review", kind: "required" },
    { id: "e2", from: "review", to: "develop", kind: "optional" },
    { id: "e3", from: "review", to: "release", kind: "optional" },
  ],
  loops: [{ closingEdge: "e2" }],
};

const continuing = { intent: "continue", gate: "none", package: { body: "What I did", refs: { results: ["RUN-5"], items: [], notes: [] } } };

function handOff(to: string, overrides: Record<string, unknown> = {}): CreatedTask {
  return {
    assignee: to, kind: "task", title: `Hand off to ${to}`, goal: "Continue with the result", doneWhen: "The result is used", outOfScope: null, effort: "lookup", reason: "The flow needs it",
    evidence: [], blocking: false, dependsOn: [], options: [], steps: [], docPath: null, handoff: continuing, ...overrides,
  } as unknown as CreatedTask;
}

// The task of `nodeId` in `round`, as the run that creates the hand-off carries it.
function contextOf(nodeId: string, taskId: string, round?: number): TaskCommitContext {
  return { pbiId: 7, vault: "work", docsVault: "work", parentTaskId: taskId, agent: "agent", runId: 11, depth: 0, flow: { flowExecutionId: "FX-001", flowNodeId: nodeId, ...(round === undefined ? {} : { flowRound: round }) } };
}

describe("a hand-off inside a loop", () => {
  it("keeps round one's key for the first call into the loop's next node and records the round and the node's loop", async () => {
    const { db, saved } = fakeFlowDb({ definition });

    await commitCreatedTasks(db, contextOf("develop", "XT-7-001", 1), [handOff("code-review")]);

    assert.deepEqual([saved[0].data.key, saved[0].data.flowRound, saved[0].data.runConfig.loop], ["FX-001:review", 1, { round: 1, max: 3, decider: true }]);
    assert.deepEqual(saved[0].data.runConfig.createTasks, ["develop", "release"]);
  });

  it("treats a task without a round as round one", async () => {
    const { db, saved } = fakeFlowDb({ definition });

    await commitCreatedTasks(db, contextOf("develop", "XT-7-001"), [handOff("code-review")]);

    assert.deepEqual([saved[0].data.key, saved[0].data.flowRound], ["FX-001:review", 1]);
  });

  it("makes the next round's task when the deciding agent hands back: keyed per round, marked and pinned, waiting for the sender", async () => {
    const { db, saved, handoffs } = fakeFlowDb({ definition });

    await commitCreatedTasks(db, contextOf("review", "XT-7-002", 1), [handOff("develop")]);

    const task = saved[0];

    assert.deepEqual([task.assignee, task.data.key, task.data.flowRound, task.data.flowNodeId, task.data.dependsOn], ["agent:dev", "FX-001:develop:r2", 2, "develop", ["XT-7-002"]]);
    assert.deepEqual(task.data.runConfig, { approval: "ask", createTasks: ["code-review"], mustHandOff: ["code-review"], loop: { round: 2, max: 3, decider: false } });
    assert.deepEqual([handoffs.length, handoffs[0].fromTaskId], [1, "XT-7-002"]);
  });

  it("keeps the round while the agents hand on inside the loop", async () => {
    const { db, saved } = fakeFlowDb({ definition });

    await commitCreatedTasks(db, contextOf("develop", "XT-7-003", 2), [handOff("code-review")]);

    assert.deepEqual([saved[0].data.key, saved[0].data.flowRound, saved[0].data.runConfig.loop], ["FX-001:review:r2", 2, { round: 2, max: 3, decider: true }]);
  });

  it("gives the deciding agent of the last round a run config that can only hand on or stop", async () => {
    const { db, saved } = fakeFlowDb({ definition });

    await commitCreatedTasks(db, contextOf("develop", "XT-7-005", 3), [handOff("code-review")]);

    assert.deepEqual([saved[0].data.key, saved[0].data.runConfig.createTasks, saved[0].data.runConfig.loop], ["FX-001:review:r3", ["release"], { round: 3, max: 3, decider: true }]);
  });

  it("joins the round's open task when the same round is handed back to twice, not a second task", async () => {
    const existing = { id: "XT-7-006", status: "open", data: { key: "FX-001:develop:r2", flowRound: 2, dependsOn: ["XT-7-002"] } };
    const { db, saved, updated } = fakeFlowDb({ definition, existing });

    const ids = await commitCreatedTasks(db, contextOf("review", "XT-7-002", 1), [handOff("develop")]);

    assert.deepEqual([ids, saved.length, updated[0].data.key], [["XT-7-006"], 0, "FX-001:develop:r2"]);
  });

  it("refuses a hand-back past the maximum with a readable error and writes nothing", async () => {
    const { db, saved, handoffs, updated } = fakeFlowDb({ definition });

    await assert.rejects(
      commitCreatedTasks(db, contextOf("review", "XT-7-004", 3), [handOff("develop")]),
      { message: 'The loop through "develop", "review" is at its last round (3 of 3): "review" can\'t hand back to "develop". Hand on to the step after the loop, or stop.' },
    );
    assert.deepEqual([saved, handoffs, updated], [[], [], []]);
  });

  it("refuses the hand-back past a lower maximum the flow set", async () => {
    const { db, saved } = fakeFlowDb({ definition: { ...definition, loops: [{ closingEdge: "e2", max: 1 }] } });

    await assert.rejects(commitCreatedTasks(db, contextOf("review", "XT-7-004", 1), [handOff("develop")]), /last round \(1 of 1\)/);
    assert.deepEqual(saved, []);
  });

  it("allows a hand-off to a node outside the loop in any round, with the plain key and no round", async () => {
    for (const round of [1, 2, 3]) {
      const { db, saved } = fakeFlowDb({ definition });

      await commitCreatedTasks(db, contextOf("review", "XT-7-004", round), [handOff("release")]);

      assert.deepEqual([saved[0].data.key, saved[0].data.flowRound, saved[0].data.runConfig.loop], ["FX-001:release", undefined, undefined], `round ${round}`);
    }
  });

  it("lets a task the loop's agent creates for no node stay in that agent's round", async () => {
    const { db, saved } = fakeFlowDb({ definition });

    await commitCreatedTasks(db, contextOf("review", "XT-7-004", 2), [handOff("research")]);

    assert.deepEqual([saved[0].assignee, saved[0].data.flowNodeId, saved[0].data.flowRound, saved[0].data.key], ["agent:*", "review", 2, undefined]);
  });

  it("is unchanged outside a loop: no round on the task or in its run config", async () => {
    const plain: FlowDefinition = { nodes: definition.nodes.slice(0, 2), edges: [definition.edges[0]] };
    const { db, saved } = fakeFlowDb({ definition: plain });

    await commitCreatedTasks(db, contextOf("develop", "XT-7-001"), [handOff("code-review")]);

    assert.deepEqual([saved[0].data.key, "flowRound" in saved[0].data, "loop" in saved[0].data.runConfig], ["FX-001:review", false, false]);
  });
});

const LAST_ROUND = "The loop through \"develop\", \"review\" is at its last round (3 of 3): \"review\" can't hand back to \"develop\". Hand on to the step after the loop, or stop.";

describe("what the tools say before a hand-off is noted", () => {
  const flowOf = (round: number) => ({ flowExecutionId: "FX-001", flowNodeId: "review", flowRound: round });

  it("refuses the hand-back past the maximum while the agent can still choose, and lets it hand back before that and hand on at any time", async () => {
    const { db } = fakeFlowDb({ definition });

    assert.equal(await loopRefusalOf(db, flowOf(3), "develop", []), LAST_ROUND);
    assert.equal(await loopRefusalOf(db, flowOf(2), "develop", []), null);
    assert.equal(await loopRefusalOf(db, flowOf(3), "release", []), null);
    assert.equal(await loopRefusalOf(db, null, "develop", []), null);
  });

  it("refuses the same hand-back from a helper task the deciding agent created, which carries its node and round", async () => {
    const { db } = fakeFlowDb({ definition });

    assert.equal(await loopRefusalOf(db, { ...flowOf(3), flowNodeId: "review" }, "develop", ["research"]), LAST_ROUND);
  });

  it("refuses the second of a hand-back and a hand-on in the same run", async () => {
    const { db } = fakeFlowDb({ definition });

    assert.match(String(await loopRefusalOf(db, flowOf(1), "develop", ["release"])), /already handed on out of the loop in this run.*can't hand back to "develop"/);
    assert.match(String(await loopRefusalOf(db, flowOf(1), "release", ["develop"])), /already handed back to the loop's first step.*can't hand on to "release"/);
    assert.equal(await loopRefusalOf(db, flowOf(1), "release", ["research", "release"]), null);
  });

  it("is what the hand_off tool answers: a tool error that names the limit, and nothing noted", async () => {
    const { db } = fakeFlowDb({ definition });
    const noted: CreatedTask[] = [];
    const noDuplicates = { check: () => null, remember: () => undefined } as unknown as DuplicateGuard;
    const limits = { depth: 1, maxDepth: 3, maxPerRun: 5, maxPerPbi: 15, createdOnPbi: 0 };
    const tool = createHandOffTool(["develop", "release"], noted, noDuplicates, new ReadLog("n"), limits, (kind, earlier) => loopRefusalOf(db, flowOf(3), kind, earlier));
    const input = {
      to: "develop", item: "task", intent: "continue", gate: "none", title: "Another round", package: { body: "Findings", results: [], items: [], notes: [] }, goal: "Fix the findings.",
      done_when: "The findings are fixed", out_of_scope: null, effort: "lookup", reason: "The review found problems.", evidence: [{ source: "S0", ref: "PBI", note: "n" }], blocking: false, depends_on: [], options: [], steps: [], doc_path: null,
    };

    const refused = await tool.handler(input);
    const handedOn = await tool.handler({ ...input, to: "release" });

    assert.equal(refused.isError, true);
    assert.match(String(refused.text), /last round \(3 of 3\)/);
    assert.deepEqual([handedOn.isError, noted.map((task) => task.assignee)], [undefined, ["release"]]);
  });
});

describe("a task a loop node's agent creates for a person", () => {
  it("stays in the round of the task that made it, a question and a task for a person alike", async () => {
    for (const task of [handOff("user", { kind: "question", options: ["a", "b"], handoff: null }), handOff("user", { kind: "task", handoff: null, steps: [{ action: "Check it", source: "other", resource: "x", query: null, timeRange: null, reportBack: "ok" }] })]) {
      const { db, saved } = fakeFlowDb({ definition });

      await commitCreatedTasks(db, contextOf("review", "XT-7-004", 2), [task]);

      assert.deepEqual([saved[0].data.flowNodeId, saved[0].data.flowRound], ["review", 2], String(task.kind));
    }
  });
});
