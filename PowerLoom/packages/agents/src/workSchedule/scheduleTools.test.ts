import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { fileURLToPath } from "node:url";
import type { AgentDefinition } from "@agenttools/config";
import type { localItem } from "@powerloom/db";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { sessionAgentOf } from "../agentSessions/sessionAgent";
import { DuplicateGuard } from "../DuplicateGuard";
import type { TaskContext } from "../models/TaskContext";
import { noRepos } from "../repos/openRepos";
import { loadStageSkills } from "../stage";
import { AgentToolset } from "../toolset/AgentToolset";
import { SCHEDULE_INTEGRATION, SCHEDULE_SKILL, offersSchedule } from "./scheduleIntegration";

type ItemRow = typeof localItem.$inferSelect;

interface SentRequest {
  method: string;
  path: string;
  body: any;
}

const AUTO = { runConfig: { approval: "auto" } };
const TOOLS = ["workSchedule_read", "workSchedule_forecast", "workSchedule_save"];
const ESTIMATE = { human_hours: 3, stages: [{ stage: "implement", agent_hours: 1, user_hours: 0.5 }], basis: "two files and one test" };
const FORECAST = { slots: [], items: [], diff: { addedSlots: [], removedSlots: [], changedItems: [] }, lanes: 1, capacitySource: "fallback", google: "off", saved: false };
const SKILL_FOLDER = fileURLToPath(new URL("../../../../skills", import.meta.url));

function agentOf(agentId: string): AgentDefinition {
  return AGENT_DEFAULTS.find((definition) => definition.id === agentId)!;
}

function withoutGrant(agent: AgentDefinition): AgentDefinition {
  return { ...agent, capabilities: { ...agent.capabilities, integrations: { ...agent.capabilities.integrations, [SCHEDULE_INTEGRATION]: false } } };
}

function toolsetOf(agent: AgentDefinition, data: object = {}): AgentToolset {
  const db = { execute: async () => ({ rows: [] }) };
  const context = { agent, deps: { ado: null, powerloomUrl: "http://powerloom.test", docsVaultName: "docs", vaultRoot: "D:/vault/backlog", docsRoot: "D:/vault/docs", db, outside: {}, skillFolders: async () => [] }, skills: { tools: [], skills: [] } } as unknown as TaskContext;
  const task = { id: "RT-001", kind: "refinement", pbiId: 7, vault: "work", data } as ItemRow;
  const input = { repos: noRepos(), writers: [], depth: 1 };

  return Reflect.construct(AgentToolset, [context, { runId: 41, spentUsd: 0 }, task, input, null, DuplicateGuard.none(), { depth: 1 }]) as AgentToolset;
}

function toolNames(toolset: AgentToolset): string[] {
  return toolset.tools("S0").map((tool) => tool.name);
}

async function call(toolset: AgentToolset, name: string, input: Record<string, unknown> = {}) {
  return toolset.tools("S0").find((tool) => tool.name === name)!.handler(input);
}

// PowerLoom as the run reaches it: every request is noted, and answered as the schedule or the run outputs API would.
function fakeApi(): SentRequest[] {
  const sent: SentRequest[] = [];

  mock.method(globalThis, "fetch", async (request: Request) => {
    const path = new URL(request.url).pathname;
    const text = await request.text();
    const body = text ? JSON.parse(text) : null;

    sent.push({ method: request.method, path, body });

    return new Response(JSON.stringify(answerOf(request.method, path)), { status: 200, headers: { "content-type": "application/json" } });
  });

  return sent;
}

function answerOf(method: string, path: string): object {
  if (path.endsWith("/outputs")) {
    return { replayed: false, results: [null], lines: [] };
  }

  if (path.endsWith("/proposals")) {
    return { forecast: FORECAST, itemId: "HT-001" };
  }

  return { ...FORECAST, saved: method === "PUT" };
}

function pathsOf(sent: SentRequest[]): string[] {
  return sent.map((request) => `${request.method} ${request.path}`);
}

afterEach(() => mock.restoreAll());

describe("the Plan the schedule grant", () => {
  it("is on for Refinement, planning and the Coordinator only", () => {
    assert.deepEqual(AGENT_DEFAULTS.filter(offersSchedule).map((agent) => agent.id), ["better-refinement", "planning", "coordinator"]);
  });

  it("gives the three schedule tools", () => {
    const names = toolNames(toolsetOf(agentOf("better-refinement")));

    assert.deepEqual(TOOLS.filter((name) => names.includes(name)), TOOLS);
  });

  it("gives no schedule tool and no instructions when it is off", async () => {
    const toolset = toolsetOf(withoutGrant(agentOf("better-refinement")));

    assert.deepEqual(toolNames(toolset).filter((name) => name.startsWith("workSchedule_")), []);
    assert.doesNotMatch((await toolset.promptSections()).join("\n"), /schedule/i);
  });

  it("points the instructions to the skill", async () => {
    const sections = await toolsetOf(agentOf("better-refinement")).promptSections();

    assert.match(sections.join("\n"), /load the `powerloom-scheduling` skill/);
  });

  it("is off in an agent session", () => {
    assert.equal(offersSchedule(sessionAgentOf(agentOf("planning"))), false);
  });

  it("brings the scheduling skill, and only while it is on", async () => {
    const deps = { db: {}, skillFolders: async () => [SKILL_FOLDER] } as unknown as TaskContext["deps"];
    const agent = agentOf("better-refinement");

    const granted = await loadStageSkills(deps, agent, null);
    const refused = await loadStageSkills(deps, withoutGrant(agent), null);

    assert.ok(granted.skills.some((skill) => skill.name === SCHEDULE_SKILL));
    assert.ok(!refused.skills.some((skill) => skill.name === SCHEDULE_SKILL));
  });
});

describe("the schedule tools of a run", () => {
  it("write the recorded estimate before the forecast, and the run's end doesn't write it again", async () => {
    const sent = fakeApi();
    const toolset = toolsetOf(agentOf("better-refinement"), AUTO);

    await call(toolset, "record_estimate", ESTIMATE);
    const forecast = await call(toolset, "workSchedule_forecast");
    await call(toolset, "workSchedule_save", { locks: null });
    await toolset.commit(41);

    assert.equal(forecast.isError, undefined);
    assert.deepEqual(pathsOf(sent), ["POST /api/runs/41/outputs", "POST /api/vaults/work/schedule/forecast", "PUT /api/vaults/work/schedule"]);
    assert.equal(sent[0].body.outputs[0].kind, "estimate");
  });

  it("leave an estimate recorded after the forecast for the run's end, as another commit step", async () => {
    const sent = fakeApi();
    const toolset = toolsetOf(agentOf("better-refinement"));

    await call(toolset, "record_estimate", ESTIMATE);
    await call(toolset, "workSchedule_forecast");
    await call(toolset, "record_estimate", { ...ESTIMATE, basis: "a migration too" });
    await toolset.commit(41);

    const written = sent.filter((request) => request.path.endsWith("/outputs"));

    assert.deepEqual(written.map((request) => request.body.outputs[0].payload.basis), ["two files and one test", "a migration too"]);
    assert.notEqual(written[0].body.stepKey, written[1].body.stepKey);
  });

  it("write the same commit step when a continued run records the same estimate again", async () => {
    const sent = fakeApi();

    for (const toolset of [toolsetOf(agentOf("better-refinement")), toolsetOf(agentOf("better-refinement"))]) {
      await call(toolset, "record_estimate", ESTIMATE);
      await call(toolset, "workSchedule_forecast");
    }

    const keys = sent.filter((request) => request.path.endsWith("/outputs")).map((request) => request.body.stepKey);

    assert.equal(keys[0], keys[1]);
  });

  it("forecast without writing anything when the run recorded no estimate", async () => {
    const sent = fakeApi();

    await call(toolsetOf(agentOf("planning")), "workSchedule_forecast");

    assert.deepEqual(pathsOf(sent), ["POST /api/vaults/work/schedule/forecast"]);
  });

  it("send the calibration and no locks, and say how the run may save", async () => {
    const sent = fakeApi();
    const toolset = toolsetOf(agentOf("better-refinement"), AUTO);

    const answer = await call(toolset, "workSchedule_forecast");

    assert.equal(sent[0].body.stages.length, 8);
    assert.equal(sent[0].body.userTotal.calibrated, false);
    assert.equal(sent[0].body.locks, null);
    assert.match(answer.text, /"approval": "auto"/);
  });

  it("ask before saving without a run config", async () => {
    fakeApi();

    const answer = await call(toolsetOf(agentOf("better-refinement")), "workSchedule_forecast");

    assert.match(answer.text, /"approval": "ask"/);
  });

  it("save as the agent and its run when the run approves automatically", async () => {
    const sent = fakeApi();

    const answer = await call(toolsetOf(agentOf("better-refinement"), AUTO), "workSchedule_save");

    assert.deepEqual(pathsOf(sent), ["PUT /api/vaults/work/schedule"]);
    assert.equal(sent[0].body.runId, 41);
    assert.match(sent[0].body.actor, /better-refinement/);
    assert.match(answer.text, /"saved": true/);
  });

  it("propose instead of saving when the run asks, with nothing the run hands on or waits for", async () => {
    const sent = fakeApi();
    const toolset = toolsetOf(agentOf("planning"));

    const answer = await call(toolset, "workSchedule_save");
    await toolset.commit(41);

    assert.deepEqual(pathsOf(sent), ["POST /api/vaults/work/schedule/proposals"]);
    assert.equal(sent[0].body.runId, 41);
    assert.match(answer.text, /"saved": false/);
    assert.match(answer.text, /"proposal": "HT-001"/);
    assert.deepEqual(toolset.tasks, []);
  });

  it("mark the forecast as writing, since it stores the estimate", () => {
    const tools = toolsetOf(agentOf("better-refinement")).tools("S0");
    const readOnly = TOOLS.map((name) => tools.find((tool) => tool.name === name)!.annotations?.readOnly);

    assert.deepEqual(readOnly, [true, false, false]);
  });
});
