import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ToolPolicyCall } from "@agenttools/runtime";
import { IMPLEMENTATION_STOP } from "../implementation/implementationStop";
import { PLANNING_STOP } from "../planning/planningStop";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { workStopRefusal } from "./workStop";

function call(name: string, input: unknown): ToolPolicyCall {
  return { callId: "c1", name, input, taskId: null, agentType: null };
}

function handOff(overrides: Partial<CreatedTask>): CreatedTask {
  return {
    assignee: "user", kind: "question", title: "Archive after how many days?", goal: "Orders past their expiry stay open.", doneWhen: "a number of days",
    outOfScope: null, effort: "lookup", reason: "The archiver's cut-off depends on it.", evidence: [], blocking: true, dependsOn: [], options: ["30", "90"],
    steps: [], form: null, docPath: null, handoff: { intent: "ask", gate: "none", package: { body: "The cut-off is not in the PBI.", refs: { results: [], items: [], notes: [] } } },
    ...overrides,
  };
}

const QUESTION = handOff({});
const HAND_BACK = handOff({ assignee: "planning", kind: "task", blocking: false, handoff: { intent: "continue", gate: "none", package: { body: "The review asks for a nightly job.", refs: { results: [], items: [], notes: [] } } } });
const SUB_AGENT = call("Agent", { subagent_type: "gsd-executor", description: "Execute plan 01-01" });

describe("workStopRefusal in planning", () => {
  it("refuses GSD's plan-phase and sub-agents once the run asked a blocking question, also to a run that reads the step's skill", () => {
    const refusals = [call("Skill", { skill: "gsd:gsd-plan-phase", args: "2" }), call("Skill", { skill: "gsd-plan-phase" }), SUB_AGENT, call("Read", { file_path: ".codex/skills/gsd-plan-phase/SKILL.md" })];

    for (const refused of refusals) {
      assert.equal(workStopRefusal(refused, [QUESTION], PLANNING_STOP)?.allow, false);
    }

    assert.match(workStopRefusal(SUB_AGENT, [QUESTION], PLANNING_STOP)?.reason ?? "", /Agent was blocked: this run asked a blocking question.* write_result, status blocked/);
  });

  it("keeps reads, notes, other GSD steps and further questions open", () => {
    const allowed = [call("Read", { file_path: "src/Orders/OrderArchiver.cs" }), call("Write", { file_path: ".planning/research/FACTS.md" }), call("Skill", { skill: "gsd:gsd-discuss-phase" }), call("hand_off", { item: "question" })];

    for (const open of allowed) {
      assert.equal(workStopRefusal(open, [QUESTION], PLANNING_STOP), null);
    }
  });

  it("lets planning go on without a question, with a non-blocking one, or with a plain task", () => {
    assert.equal(workStopRefusal(SUB_AGENT, [], PLANNING_STOP), null);
    assert.equal(workStopRefusal(SUB_AGENT, [handOff({ blocking: false })], PLANNING_STOP), null);
    assert.equal(workStopRefusal(SUB_AGENT, [handOff({ kind: "task", handoff: null })], PLANNING_STOP), null);
  });
});

describe("workStopRefusal in implementation", () => {
  it("refuses GSD's execute-phase and sub-agents once the run handed the plan back to planning or asked a blocking question", () => {
    const execute = call("Skill", { skill: "gsd-execute-phase", args: "1" });

    assert.equal(workStopRefusal(execute, [HAND_BACK], IMPLEMENTATION_STOP)?.allow, false);
    assert.equal(workStopRefusal(SUB_AGENT, [QUESTION], IMPLEMENTATION_STOP)?.allow, false);
    assert.equal(workStopRefusal(call("Bash", { command: "cat .codex/gsd-core/workflows/execute-phase.md" }), [HAND_BACK], IMPLEMENTATION_STOP)?.allow, false);
    assert.match(workStopRefusal(execute, [HAND_BACK], IMPLEMENTATION_STOP)?.reason ?? "", /handed the plan back to planning or asked a blocking question, so nothing more is built/);
  });

  it("lets the build go on before such a hand-off, and with the hand-over review a person gets", () => {
    const review = handOff({ kind: "task", blocking: false, handoff: { intent: "review", gate: "none", package: { body: "Review and push the branch.", refs: { results: [], items: [], notes: [] } } } });

    assert.equal(workStopRefusal(SUB_AGENT, [], IMPLEMENTATION_STOP), null);
    assert.equal(workStopRefusal(SUB_AGENT, [review], IMPLEMENTATION_STOP), null);
    assert.equal(workStopRefusal(call("Skill", { skill: "gsd-verify-work" }), [HAND_BACK], IMPLEMENTATION_STOP), null);
  });
});
