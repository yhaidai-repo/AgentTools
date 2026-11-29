import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { RunConfig } from "@powerloom/core";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { assignableTypesOf } from "../taskCreation/assignableTypesOf";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { allowedTargets } from "../taskCreation/taskTargets";
import { handOverInstructions } from "./handOverInstructions";
import { handOverRefusal } from "./handOverRefusal";
import { handOverOf } from "./handOverRules";
import { hasBranchReviewer } from "./hasBranchReviewer";
import { implementationBlock } from "./implementationBlock";
import type { HandOver } from "./models/HandOver";
import type { HandOverFacts } from "./models/HandOverFacts";

const CAN_ASSIGN = ["planning", "review"];
const FACTS: HandOverFacts = { canAssign: CAN_ASSIGN, hasBranchReviewer: true, handedOn: new Map() };
const NO_REVIEWER: HandOverFacts = { ...FACTS, hasBranchReviewer: false };
const PERSON_ONLY: HandOver = { toPerson: true, nextSteps: [], personWaitsFor: null, refusedSteps: [], handedOn: new Map() };
const TO_REVIEW: HandOver = { ...PERSON_ONLY, toPerson: false, nextSteps: ["review"] };
const AFTER_REVIEW: HandOver = { ...PERSON_ONLY, nextSteps: ["review"], personWaitsFor: "review" };
const FLOW_REVIEW: Partial<RunConfig> = { approval: "auto", createTasks: ["review"], mustHandOff: ["review"] };

function taskWith(runConfig: Partial<RunConfig> | null, pbiId: number | null = 7) {
  return { data: runConfig ? { runConfig } : {}, pbiId, flowExecutionId: null as string | null };
}

function flowTaskWith(runConfig: Partial<RunConfig>, pbiId: number | null = 7) {
  return { data: { runConfig, flowNodeId: "implement" }, pbiId, flowExecutionId: "FX-1" };
}

function created(assignee: string, intent: "continue" | "review" | "ask" | null, dependsOn: string[] = [], kind: "task" | "question" = "task"): CreatedTask {
  return { assignee, kind, dependsOn, handoff: intent ? { intent } : null } as unknown as CreatedTask;
}

function approvedBlockOf(handOver: HandOver): string {
  const workspace = { repo: { name: "shop", remoteUrl: "https://example.invalid/shop", defaultBranch: "main" }, branch: "powerloom/pbi-7", baseBranch: "main", gsd: true };

  return implementationBlock({ subject: "PBI", handOver, outcome: { kind: "approved", reviewId: null, planVersion: 1 }, workspace, commands: { build: null, test: null } });
}

function reviewer(overrides: { enabled?: boolean; integrations?: Record<string, boolean> }): AgentDefinition {
  return { enabled: overrides.enabled ?? true, handles: ["review"], capabilities: { integrations: overrides.integrations ?? {} } } as unknown as AgentDefinition;
}

function storeOf(...agents: AgentDefinition[]) {
  return { list: async () => agents };
}

describe("handOverOf on approval ask", () => {
  it("gives the branch to a person, and outside a flow refuses a review", () => {
    const expected = { ...PERSON_ONLY, refusedSteps: ["review"] };

    assert.deepEqual(handOverOf(taskWith(null), FACTS), expected);
    assert.deepEqual(handOverOf(taskWith({ approval: "ask" }), FACTS), expected);
  });

  it("also owes a flow's required next step", () => {
    const handOver = handOverOf(flowTaskWith({ ...FLOW_REVIEW, approval: "ask" }), FACTS);

    assert.deepEqual(handOver, { ...PERSON_ONLY, nextSteps: ["review"] });
  });
});

describe("handOverOf on approval auto in a flow", () => {
  it("hands the build to the required next step, without a person", () => {
    assert.deepEqual(handOverOf(flowTaskWith(FLOW_REVIEW), NO_REVIEWER), TO_REVIEW);
    assert.deepEqual(handOverOf(flowTaskWith({ approval: "auto", createTasks: ["test", "review"], mustHandOff: ["test"] }), FACTS).nextSteps, ["test"]);
  });

  it("hands the build to an optional review the flow lets it create", () => {
    assert.deepEqual(handOverOf(flowTaskWith({ approval: "auto", createTasks: ["review"] }), NO_REVIEWER), TO_REVIEW);
  });

  it("leaves the build to a person when no next step can take it, planning never counting as one", () => {
    assert.deepEqual(handOverOf(flowTaskWith({ approval: "auto", createTasks: [] }), FACTS), PERSON_ONLY);
    assert.deepEqual(handOverOf(flowTaskWith({ approval: "auto", createTasks: ["planning"], mustHandOff: ["planning"] }), FACTS), PERSON_ONLY);
  });
});

describe("handOverOf on approval auto outside a flow", () => {
  it("hands to review when an agent can do it, and to a person after it", () => {
    assert.deepEqual(handOverOf(taskWith({ approval: "auto" }), FACTS), AFTER_REVIEW);
  });

  it("hands to a person, and refuses a review, when no agent can review or the task has no PBI", () => {
    const personOnly = { ...PERSON_ONLY, refusedSteps: ["review"] };

    assert.deepEqual(handOverOf(taskWith({ approval: "auto" }), NO_REVIEWER), personOnly);
    assert.deepEqual(handOverOf(taskWith({ approval: "auto" }, null), FACTS), personOnly);
    assert.deepEqual(handOverOf(taskWith({ approval: "auto" }), { ...FACTS, canAssign: ["planning"] }), personOnly);
  });

  it("makes the person wait for a required review only when an agent can do it", () => {
    assert.deepEqual(handOverOf(taskWith(FLOW_REVIEW), NO_REVIEWER), { ...PERSON_ONLY, nextSteps: ["review"] });
  });
});

describe("hasBranchReviewer", () => {
  it("needs an enabled review agent with Read unpushed branches or Read PC checkouts", async () => {
    assert.equal(await hasBranchReviewer(storeOf(reviewer({ enabled: false, integrations: { readLocalBranches: true } }))), false);
    assert.equal(await hasBranchReviewer(storeOf(reviewer({}))), false);
    assert.equal(await hasBranchReviewer(storeOf(reviewer({ integrations: { readLocalBranches: true } }))), true);
    assert.equal(await hasBranchReviewer(storeOf(reviewer({ integrations: { readPcCheckouts: true } }))), true);
  });

  it("is false on the shipped defaults", async () => {
    assert.equal(await hasBranchReviewer(storeOf(...AGENT_DEFAULTS)), false);
  });
});

describe("the implementation run's hand-over line", () => {
  it("tells an auto flow run to hand off to review and not to a person", () => {
    const block = approvedBlockOf(TO_REVIEW);

    assert.match(block, /No plan approval is required \(approval auto\): build the latest plan, v1/);
    assert.match(block, /Hand-over, after write_implementation: hand_off to `review` with intent continue/);
    assert.match(block, /Don't hand the branch to a person/);
    assert.doesNotMatch(block, /hand_off to `person`/);
  });

  it("tells an ask run to hand the branch to a person", () => {
    const block = approvedBlockOf(PERSON_ONLY);

    assert.match(block, /Hand-over, after write_implementation: hand_off to `person`, item task, intent review, gate none/);
    assert.doesNotMatch(block, /`review`/);
  });

  it("tells an ask flow run to do both: the person and the required step", () => {
    const instructions = handOverInstructions({ ...PERSON_ONLY, nextSteps: ["review"] });

    assert.match(instructions, /^hand_off to `person`/);
    assert.match(instructions, /Also: hand_off to `review` with intent continue/);
  });

  it("tells an auto run outside a flow to hand to review first, then to a person who waits for it", () => {
    const instructions = handOverInstructions(AFTER_REVIEW);

    assert.match(instructions, /^hand_off to `review` with intent continue.* Then hand_off to `person`/);
    assert.match(instructions, /give their task depends_on: \["new:<n>"\]/);
  });

  it("tells a re-run not to hand to the same step again, and to wait for the earlier one", () => {
    const instructions = handOverInstructions({ ...AFTER_REVIEW, handedOn: new Map([["review", "XT-7-009"]]) });

    assert.match(instructions, /already handed the work to `review` \(XT-7-009\): don't hand off to it again/);
    assert.match(instructions, /give their task blocked_by: \["XT-7-009"\]/);
  });
});

describe("handOverRefusal", () => {
  it("redirects a person hand-over of an auto flow run to the next step", () => {
    for (const intent of ["review", "continue"] as const) {
      assert.match(handOverRefusal(TO_REVIEW, created("user", intent), []) ?? "", /hand_off to review with intent continue/);
    }
  });

  it("lets an auto run ask a person and hand on to agents", () => {
    assert.equal(handOverRefusal(TO_REVIEW, created("user", "ask"), []), null);
    assert.equal(handOverRefusal(TO_REVIEW, created("user", "ask", [], "question"), []), null);
    assert.equal(handOverRefusal(TO_REVIEW, created("review", "continue"), []), null);
  });

  it("refuses a review the run hands nothing to", () => {
    const refusal = handOverRefusal({ ...PERSON_ONLY, refusedSteps: ["review"] }, created("review", "continue"), []);

    assert.match(refusal ?? "", /hand the branch to a person/);
  });

  it("accepts the person's task that waits for this run's review or an earlier run's", () => {
    const earlierRun = { ...AFTER_REVIEW, handedOn: new Map([["review", "XT-7-009"]]) };

    assert.equal(handOverRefusal(AFTER_REVIEW, created("user", "review", ["new:1"]), [created("review", "continue")]), null);
    assert.equal(handOverRefusal(earlierRun, created("user", "review", ["XT-7-009"]), []), null);
    assert.match(handOverRefusal(AFTER_REVIEW, created("user", "review", ["new:1"]), [created("planning", "continue")]) ?? "", /publishes after the review/);
  });
});

describe("review as a hand-off receiver", () => {
  it("is a task type the implementation agent may hand on to, except in a fix run", () => {
    const implementation = AGENT_DEFAULTS.find((agent) => agent.id === "implementation")!;
    const [review] = allowedTargets(["review"]);

    assert.deepEqual(assignableTypesOf({ kind: "implement", data: {} }, implementation.canAssign), ["planning", "review"]);
    assert.deepEqual(assignableTypesOf({ kind: "fix", data: {} }, implementation.canAssign), ["planning"]);
    assert.deepEqual([review.type, review.kind, review.scope, review.prefix], ["review", "review", "pbi", "XT"]);
  });
});
