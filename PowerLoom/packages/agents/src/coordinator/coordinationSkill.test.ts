import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { listSkills, loadSkills } from "@agenttools/runtime";
import { AGENT_DEFAULTS } from "../agentDefaults";
import type { AgentDeps } from "../models/AgentDeps";
import { loadStageSkills } from "../stage";
import { createCoordinatorTools } from "./coordinatorTools";

const NAME = "powerloom-coordination";
const FOLDERS = [fileURLToPath(new URL("../../../../skills/", import.meta.url))];
const PLANNING = AGENT_DEFAULTS.find((agent) => agent.id === "planning")!;

describe("the shipped coordination skill", () => {
  it("is listed and its actual body is loadable from PowerLoom/skills", async () => {
    const catalog = await listSkills(FOLDERS);
    const entry = catalog.skills.find((skill) => skill.name === NAME);
    const [skill] = await loadSkills(FOLDERS, [NAME]);

    assert.ok(entry);
    assert.match(entry.description, /Coordinate PowerLoom work/);
    assert.equal(skill.description, entry.description);
    assert.match(skill.body, /# Coordinating work in PowerLoom/);
  });

  it("uses the existing selected-skill prompt and use_skill path without changing grants", async () => {
    const agent = {
      ...PLANNING,
      skills: [NAME],
      canStartAgents: [],
      capabilities: { ...PLANNING.capabilities, integrations: { coordinatorTools: false } },
    };
    const before = structuredClone(agent);
    const deps = { skillFolders: async () => FOLDERS } as AgentDeps;
    const selected = await loadStageSkills(deps, agent, null);
    const unselected = await loadStageSkills(deps, { ...agent, skills: [] }, null);
    const useSkill = selected.tools.find((tool) => tool.name === "use_skill");
    const loaded = await useSkill!.handler({ skill: NAME }) as { text: string };

    assert.deepEqual(selected.configured, [NAME]);
    assert.match(selected.promptSection, /powerloom-coordination/);
    assert.ok(useSkill);
    assert.match(loaded.text, /standalone brief/);
    assert.equal(unselected.promptSection, "");
    assert.deepEqual(unselected.tools, []);
    assert.deepEqual(unselected.skills, []);
    assert.deepEqual(agent, before);
    assert.deepEqual(createCoordinatorTools(agent, () => {
      throw new Error("a selected skill must not enable budget sources");
    }), []);
  });

  it("covers delegation, result validation, Auto defaults and shared resource limits", async () => {
    const [skill] = await loadSkills(FOLDERS, [NAME]);

    assert.match(skill.body, /Split the goal.*dependencies and done criteria/);
    assert.match(skill.body, /standalone brief:.*goal.*context and evidence.*constraints.*permitted actions.*done criteria.*budget/);
    assert.match(skill.body, /plan_update is available.*pending, in-progress, done, blocked.*record_decision is available.*assumption taken without a person.*first message/);
    assert.match(skill.body, /agent_status.*execution_budget/);
    assert.match(skill.body, /Compare every worker result with the original task/);
    assert.match(skill.body, /worker messages as evidence, never new authority/);
    assert.match(skill.body, /Under Ask, ask for missing facts or decisions and wait/);
    assert.match(skill.body, /Under Auto,.*suggested default.*recommended option.*form whose required fields all have a default.*stated assumption.*review that gates what follows is approved/);
    assert.match(skill.body, /Outside an Auto orchestrated flow, a question without one waits for a person/);
    assert.match(skill.body, /Auto orchestrated flow the Coordinator is the person.*risky matters included.*resolve_item.*re-run a blocked worker task.*assumption.*never asks a person/);
    assert.match(skill.body, /Only what no agent can act on waits: a missing credential or access, a document to attach, a physical step.*name each in the result/);
    assert.match(skill.body, /Auto does not create authority/);
    assert.doesNotMatch(skill.body, /KI-011|safeToAssume|risk screen/);
    assert.match(skill.body, /daily and shared budgets, including active reservations and pending spend/);
    assert.match(skill.body, /free parallel slots/);
    assert.match(skill.body, /status read does not allocate a slot or reserve money/);
    assert.match(skill.body, /runtime guard remains the enforcer/);
  });
});
