import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { listSkills, loadSkills } from "@agenttools/runtime";
import { AGENT_DEFAULTS } from "../agentDefaults";
import type { AgentDeps } from "../models/AgentDeps";
import { readLoadedSkill } from "../skills/readLoadedSkill";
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

  it("uses the existing selected-skill prompt and skill_get path without changing grants", async () => {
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
    const loaded = readLoadedSkill(selected.skills, NAME);

    assert.deepEqual(selected.configured, [NAME]);
    assert.match(selected.promptSection, /powerloom-coordination/);
    assert.match(loaded.ok ? loaded.value.text : loaded.error, /standalone brief/);
    assert.equal(unselected.promptSection, "");
    assert.deepEqual(unselected.skills, []);
    assert.deepEqual(agent, before);
    assert.deepEqual(createCoordinatorTools(agent, () => {
      throw new Error("a selected skill must not enable budget sources");
    }), []);
  });

  it("says how to call a worker: a live session or a task, and how often, in a section of at most 15 lines", async () => {
    const [skill] = await loadSkills(FOLDERS, [NAME]);
    const section = skill.body.split(/^## /m).find((part) => part.startsWith("How to call a worker"))!;

    assert.ok(section.trim().split(/\r?\n/).length <= 15);
    assert.match(section, /\*\*Live session\*\*.*short, interactive work.*back and forth.*review or follow-ups.*steer turn by turn.*A live worker only answers: it changes nothing and creates no tasks/);
    assert.match(section, /\*\*Task\*\*.*anything that changes code or data.*long, independent or parallel work.*branch or worktree.*survive your run ending/);
    assert.match(section, /\*\*How many calls:\*\* as many as the done criteria need.*fewer, larger, well-briefed calls.*stop when the result is verified.*Never call again only to retry the same brief unchanged: change the brief, or call a different worker/);
    assert.doesNotMatch(section, /do it yourself|person may need to approve/);
    assert.match(section, /free parallel slots and budgets \(execution_budget\)/);
  });

  it("is what the shipped Coordinator's prompt points to", async () => {
    const prompt = await readFile(new URL("../../prompts/coordinator.md", import.meta.url), "utf8");

    assert.match(prompt, /`powerloom-coordination` skill.*"How to call a worker" section/);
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
    assert.match(skill.body, /user_decides.*never answered that way and waits for the user in every flow/);
    assert.match(skill.body, /Auto orchestrated flow the Coordinator is the person.*risky matters included.*resolve_item.*continue \(rerun\) a blocked worker task.*assumption.*never asks a person/);
    assert.match(skill.body, /Only what no agent can act on waits: a missing credential or access, a document to attach, a physical step.*name each in the result/);
    assert.match(skill.body, /Auto does not create authority/);
    assert.doesNotMatch(skill.body, /KI-011|safeToAssume|risk screen/);
    assert.match(skill.body, /daily and shared budgets, including active reservations and pending spend/);
    assert.match(skill.body, /free parallel slots/);
    assert.match(skill.body, /status read does not allocate a slot or reserve money/);
    assert.match(skill.body, /runtime guard remains the enforcer/);
  });
});
