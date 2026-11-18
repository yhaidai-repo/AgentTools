import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { followUpOf } from "../betterRefinement/commitBetterRefinement";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { followUpDependsOn, followUpItem } from "./refinementFollowUp";

const RUN = { pbiId: 30474, runId: 1438, taskId: "RT-30474-001" };

describe("refinement follow-up", () => {
  it("waits for the user's items and the run's research when the run handed work to the user", () => {
    const dependsOn = followUpDependsOn({ ...RUN, userItemIds: ["Q-30474-001", "HT-30474-002"], agentItemIds: ["AT-30474-001"], planningQueued: false });

    assert.deepEqual(dependsOn, ["Q-30474-001", "HT-30474-002", "AT-30474-001"]);
  });

  it("is not needed without user items or when the run queued planning", () => {
    assert.deepEqual(followUpDependsOn({ ...RUN, userItemIds: [], agentItemIds: ["AT-30474-001"], planningQueued: false }), []);
    assert.deepEqual(followUpDependsOn({ ...RUN, userItemIds: ["Q-30474-001"], agentItemIds: [], planningQueued: true }), []);
  });

  it("takes Better Refinement's created tasks by assignee, in their committed order", () => {
    const tasks = [{ assignee: "user" }, { assignee: "research" }, { assignee: "user" }, { assignee: "docs" }] as CreatedTask[];

    const followUp = followUpOf({ id: RUN.taskId, pbiId: RUN.pbiId }, RUN.runId, tasks, ["Q-30474-001", "AT-30474-001", "HT-30474-002", "WT-007"]);

    assert.deepEqual({ users: followUp.userItemIds, agents: followUp.agentItemIds, planning: followUp.planningQueued }, { users: ["Q-30474-001", "HT-30474-002"], agents: ["AT-30474-001"], planning: false });
  });

  it("hands the work on with a continue hand-off that PowerLoom attaches to the refinement already open or a new one", () => {
    const item = followUpItem({ ...RUN, userItemIds: ["Q-30474-001"], agentItemIds: [], planningQueued: false }, "better-refinement") as Record<string, any>;

    assert.deepEqual(item.attach, { kind: "refinement", excludeTaskId: "RT-30474-001" });
    assert.deepEqual([item.prefix, item.pbiId, item.kind, item.data.dependsOn], ["RT", 30474, "refinement", ["Q-30474-001"]]);
    assert.deepEqual([item.handoff.fromTaskId, item.handoff.fromAgent, item.handoff.toKind, item.handoff.intent, item.handoff.refs.items], ["RT-30474-001", "better-refinement", "agent", "continue", ["Q-30474-001"]]);
    assert.match(item.handoff.body, /Refinement v@item.refinementVersion handed questions/);
  });

  it("hands nothing on when no follow-up is needed", () => {
    assert.equal(followUpItem({ ...RUN, userItemIds: [], agentItemIds: [], planningQueued: false }, "better-refinement"), null);
  });
});
