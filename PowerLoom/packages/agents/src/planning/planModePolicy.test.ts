import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ToolPolicyCall } from "@agenttools/runtime";
import type { PlanMode } from "@powerloom/db";
import { planModeRefusal } from "./planModePolicy";

function skill(name: string): ToolPolicyCall {
  return { callId: "c1", name: "Skill", input: { skill: name }, taskId: "t1", agentType: "planning" };
}

function agent(type: string): ToolPolicyCall {
  return { callId: "c2", name: "Agent", input: { subagent_type: type, prompt: "plan" }, taskId: "t1", agentType: "planning" };
}

function read(path: string): ToolPolicyCall {
  return { callId: "c3", name: "Read", input: { file_path: path }, taskId: "t1", agentType: "planning" };
}

function shell(command: string): ToolPolicyCall {
  return { callId: "c4", name: "Bash", input: { command }, taskId: "t1", agentType: "planning" };
}

function refusalIn(level: PlanMode["level"] | null) {
  const mode: PlanMode | undefined = level ? { level, reason: "Because." } : undefined;

  return planModeRefusal(() => mode);
}

describe("planModeRefusal before plan_mode (KI-039)", () => {
  it("refuses GSD's phase steps and every sub-agent, and says to call plan_mode first", () => {
    const refuse = refusalIn(null);

    for (const call of [skill("gsd-new-project"), skill("gsd-discuss-phase"), skill("gsd-plan-phase"), agent("gsd-planner"), agent("Explore")]) {
      assert.match(refuse(call)?.reason ?? "", /call plan_mode first/, call.name);
    }
  });

  it("leaves reads, other skills and the planning checklist open", () => {
    const refuse = refusalIn(null);

    for (const call of [read("src/a.ts"), skill("powerloom-planning-checklist"), skill("gsd-verify-work")]) {
      assert.equal(refuse(call), null, call.name);
    }
  });

  it("also refuses a phase step named by the workflow file, as a run without the Skill tool reads it", () => {
    assert.match(refusalIn(null)(read("gsd-core/workflows/plan-phase.md"))?.reason ?? "", /call plan_mode first/);
  });
});

describe("planModeRefusal in every mode", () => {
  it("refuses GSD's build steps, in the Skill form and in the workflow file form", () => {
    for (const level of [null, "trivial", "medium", "large"] as const) {
      const refuse = refusalIn(level);

      for (const call of [skill("gsd-quick"), skill("gsd-fast"), skill("gsd-execute-phase"), read("gsd-core/workflows/execute-phase.md")]) {
        assert.match(refuse(call)?.reason ?? "", /builds code, and planning only plans/, `${level}: ${call.name}`);
      }
    }
  });
});

describe("planModeRefusal for a shell command that lists or reads skills (FR-202)", () => {
  it("lets a listing and a grep -l over the skills pass", () => {
    const refuse = refusalIn("large");

    assert.equal(refuse(shell("ls ~/.agents/skills/*; grep -l plan ~/.agents/skills/*/SKILL.md")), null);
    assert.equal(refuse(shell("find ~/.agents/skills -name SKILL.md | head")), null);
  });

  it("refuses a content reader over a glob or a file that names a build step, and names the file", () => {
    const refuse = refusalIn("large");

    for (const command of ["cat ~/.agents/skills/gsd-*/SKILL.md", "cat ~/.agents/skills/gsd-execute-phase/SKILL.md", "sed -n 1,20p ~/.agents/gsd-core/workflows/quick.md", "ls x && head -5 skills/gsd-q*/SKILL.md"]) {
      assert.match(refuse(shell(command))?.reason ?? "", /builds code.*\(matched .*\).*List skills freely; read a non-build skill by name/, command);
    }
  });

  it("still refuses the Skill call and keeps the phase steps readable in a large plan", () => {
    const refuse = refusalIn("large");

    assert.match(refuse(skill("gsd-quick"))?.reason ?? "", /builds code/);
    assert.equal(refuse(shell("cat ~/.agents/skills/gsd-plan-phase/SKILL.md")), null);
  });
});

describe("planModeRefusal in a trivial plan", () => {
  it("refuses every GSD step and every sub-agent, and says to write the quick plan itself", () => {
    const refuse = refusalIn("trivial");

    for (const call of [skill("gsd-plan-phase"), skill("gsd-verify-work"), skill("gsd:progress"), agent("gsd-planner"), read("gsd-core/workflows/verify-work.md")]) {
      assert.match(refuse(call)?.reason ?? "", /plan_mode is trivial.*quick_task/, call.name);
    }
  });

  it("leaves reads and non-GSD skills open", () => {
    const refuse = refusalIn("trivial");

    assert.equal(refuse(read("src/a.ts")), null);
    assert.equal(refuse(skill("powerloom-planning-checklist")), null);
  });
});

describe("planModeRefusal in a medium plan", () => {
  it("refuses the phase steps and says to use the planner sub-agent or raise the mode", () => {
    const refuse = refusalIn("medium");

    for (const call of [skill("gsd-new-project"), skill("gsd-discuss-phase"), skill("gsd-plan-phase")]) {
      assert.match(refuse(call)?.reason ?? "", /phase steps are for a large plan/, call.name);
    }
  });

  it("allows gsd-planner and gsd-plan-checker twice each, then refuses the third with what to do instead", () => {
    const refuse = refusalIn("medium");

    for (const type of ["gsd-planner", "gsd-plan-checker"]) {
      assert.equal(refuse(agent(type)), null);
      assert.equal(refuse(agent(type)), null);
      assert.match(refuse(agent(type))?.reason ?? "", new RegExp(`${type} already ran 2 times.*write_plan.*raise the mode`));
    }
  });

  it("counts a prefixed sub-agent name as the same agent", () => {
    const refuse = refusalIn("medium");

    assert.equal(refuse(agent("gsd-planner")), null);
    assert.equal(refuse(agent("gsd:gsd-planner")), null);
    assert.match(refuse(agent("gsd-planner"))?.reason ?? "", /already ran 2 times/);
  });

  it("refuses any other sub-agent", () => {
    assert.match(refusalIn("medium")(agent("Explore"))?.reason ?? "", /only sub-agents are gsd-planner and gsd-plan-checker/);
  });

  it("leaves other GSD skills and reads open", () => {
    const refuse = refusalIn("medium");

    assert.equal(refuse(skill("gsd-verify-work")), null);
    assert.equal(refuse(read("src/a.ts")), null);
  });
});

describe("planModeRefusal in a large plan", () => {
  it("keeps today's rules: phase steps and sub-agents are open", () => {
    const refuse = refusalIn("large");

    for (const call of [skill("gsd-new-project"), skill("gsd-discuss-phase"), skill("gsd-plan-phase"), agent("gsd-planner"), agent("Explore")]) {
      assert.equal(refuse(call), null, call.name);
    }
  });

  it("follows the mode as plan_mode raises it, and keeps the counts of the run", () => {
    let mode: PlanMode | undefined = { level: "medium", reason: "Four files." };
    const refuse = planModeRefusal(() => mode);

    refuse(agent("gsd-planner"));
    refuse(agent("gsd-planner"));
    mode = { level: "large", reason: "A migration.", raisedFrom: "medium" };

    assert.equal(refuse(agent("gsd-planner")), null);
    assert.equal(refuse(skill("gsd-plan-phase")), null);
  });
});
