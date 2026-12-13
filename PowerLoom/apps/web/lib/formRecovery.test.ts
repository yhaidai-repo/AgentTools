import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as core from "@powerloom/core";
import type { AgentDefinition } from "@agenttools/config";
import { JsonlUsageStore, type UsageRecord } from "@agenttools/usage";
import { getUsageSummaryAction } from "../../../packages/core/src/actions/getUsageSummaryAction";
import { actionGrantChoices } from "./actionGrantForm";

const require = createRequire(import.meta.url);
class Redirect extends Error {}

// Execute actual action/component source, replacing only framework and service boundaries.
async function source(path: string, ports: Record<string, unknown>): Promise<Record<string, (...args: any[]) => any>> {
  const file = new URL(path, import.meta.url);
  const javascript = ts.transpileModule(await readFile(file, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  const sandbox = { module, exports: module.exports, require: (id: string) => id in ports ? ports[id] : require(id), FormData, Set, console };
  vm.runInNewContext(javascript, sandbox, { filename: file.pathname });
  return module.exports;
}

// The task form's panels these tests do not look at, as nothing.
const OTHER_PANELS = { "../pbi/PbiPicker": { PbiPicker: () => null }, "./PcCheckoutField": { PcCheckoutField: () => null }, "./TaskFlowPanel": { TaskFlowPanel: () => null }, "./TaskSchedulePanel": { TaskSchedulePanel: () => null } };

// The test suite fields these tests do not look at, as nothing.
const TEST_SUITE_PARTS = { "./TestSuiteFields": { TestSuiteFields: () => null }, "../lib/suiteProblem": { suiteProblem: () => ({}) }, "../lib/suiteStart": { suiteStartOf: () => ({ mode: "" }), withoutSuiteBlock: (description: string) => description } };

function form(values: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) for (const item of Array.isArray(value) ? value : [value]) data.append(key, item);
  return data;
}

it("schedule edits with empty or invalid cron preserve fields and never create immediate tasks", async () => {
  const calls: string[] = [];
  const actions = await source("../app/tasks/new/actions.ts", {
    "@powerloom/core": core, "next/cache": { revalidatePath() {} }, "next/navigation": { redirect() { throw new Redirect(); }, unstable_rethrow(error: unknown) { if (error instanceof Redirect) throw error; } },
    "@/lib/currentVault": { requireVault: async () => "synthetic" }, "@/lib/formFields": { formText: (data: FormData, key: string) => String(data.get(key) ?? "").trim() || null, readUploads: async () => [] },
    "@/lib/items": { itemPath: () => "/tasks/task-1" },
    "@/lib/actionContext": { webActionContext: () => ({}), runWebAction: async (command: core.Action<unknown, unknown>, input: any) => {
      calls.push(command.name);
      const parsed = command.input.safeParse(input);
      if (!parsed.success) return { ok: false, error: "Cron is required." };
      if (command.name === "schedule.save" && input.cron === "invalid") return { ok: false, error: "Invalid cron." };
      return command.name === "task.create" ? { ok: true, value: { taskId: "task-1", pbiId: null } } : { ok: true, value: { id: 7 } };
    } },
  });
  const base = { scheduleId: "7", title: "Typed title", description: "Typed description", type: "research", repos: ["repo-one"], enabled: "on", cron: "" };
  for (const cron of ["", "invalid"]) {
    const result = await actions.saveTaskAction(null, form({ ...base, cron }));
    assert.equal(result.ok, false);
    assert.equal(result.values.title, base.title);
    assert.equal(result.values.cron, cron);
    assert.equal(result.values.scheduleId, 7);
    const components = await source("../../../packages/ui/src/tasks/TaskForm.tsx", {
      react: { useActionState: () => [result, () => {}, false], useState: (value: unknown) => [value, () => {}] },
      "next/link": { __esModule: true, default: (props: any) => createElement("a", props) }, "../components/Field": { Field: (props: any) => props.children }, "./TaskContentFields": { TaskContentFields: (props: any) => createElement("div", null, createElement("input", { name: "title", defaultValue: props.values.title }), props.sideTop) }, ...TEST_SUITE_PARTS, "../lib/missingTaskFields": { missingTaskFields: () => ({}) }, "./GuideFields": { GuideFields: () => null }, ...OTHER_PANELS, "./ApprovalPanel": { ApprovalPanel: () => null }, "./ModelPanel": { ModelPanel: () => null }, "@powerloom/core/src/tasks/taskActions": { actionLabel: core.actionLabel },
    });
    const html = renderToStaticMarkup(components.TaskForm({ action: actions.saveTaskAction, values: result.values, types: ["research"], repos: [], cancelHref: "/tasks", searchPbi: async () => [] }));
    assert.match(html, /Save schedule/);
    assert.match(html, />Research<\/button>/);
    assert.match(html, /Typed title/);
    assert.match(html, cron === "" ? /Cron is required/ : /Invalid cron/);
  }
  assert.deepEqual(calls, ["schedule.save", "schedule.save"]);
  await assert.rejects(actions.saveTaskAction(null, form({ ...base, scheduleId: "", cron: "" })), Redirect);
  await assert.rejects(actions.saveTaskAction(null, form({ ...base, scheduleId: "", cron: "0 7 * * 1" })), Redirect);
  await assert.rejects(actions.saveTaskAction(null, form({ ...base, cron: "0 7 * * 1" })), Redirect);
  assert.deepEqual(calls.slice(2), ["task.create", "schedule.save", "schedule.save"]);
});

async function agentFixture(existing = false, builtins: AgentDefinition[] = [], listings: core.VaultActionListing[] = []) {
  const definitions = new Map<string, AgentDefinition>(builtins.map((agent) => [agent.id, agent]));
  const history = new Map<number, { version: number; text: string }>();
  const skills = new Map<string, string>();
  let skillWrites = 0, agentWrites = 0, failSave = false, loseResponse = false;
  const agents = {
    list: async () => [...definitions.values()], get: async (id: string) => definitions.get(id) ?? null,
    save: async (agent: AgentDefinition) => { if (failSave) { failSave = false; throw new Error("synthetic save failed"); } agentWrites++; definitions.set(agent.id, structuredClone(agent)); },
  };
  const template = await core.newAgentTemplate(agents as any, "synthetic-agent");
  const prompt = "Review ordinary changes with this complete prompt.";
  if (existing) definitions.set(template.id, { ...template, prompt, promptVersion: 1, handles: ["research"] });
  if (existing) history.set(1, { version: 1, text: prompt });
  const context = {
    agents, skills: { names: async () => [...skills.keys()], read: async (name: string) => skills.has(name) ? { name, folder: "synthetic", editable: true, content: skills.get(name)! } : null },
    powerloom: { addPromptVersion: async (_id: string, version: number, text: string) => {
      if (history.has(version)) return { ok: false, error: "Version already exists" };
      history.set(version, { version, text });
      return { ok: true, value: version };
    }, createSkill: async (name: string, content: string) => {
      if (skills.has(name)) return { ok: false, error: "exists already" };
      skillWrites++; skills.set(name, content);
      return loseResponse ? { ok: false, error: "response lost" } : { ok: true, value: name };
    } }, db: { select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => [...history.values()].sort((a, b) => b.version - a.version).slice(0, 1) }) }) }) }) },
  } as unknown as core.ActionContext;
  const actions = await source("../app/agents/configActions.ts", {
    "@powerloom/core": { ...core, readVaultActionListings: async () => listings }, "next/cache": { revalidatePath() {} }, "next/navigation": { redirect() { throw new Redirect(); }, unstable_rethrow(error: unknown) { if (error instanceof Redirect) throw error; } },
    "@/lib/agentConfig": { getAgentConfig: () => agents }, "@/lib/actionContext": { runWebAction: (command: any, input: unknown) => core.runAction(command, context, input) },
    "@/lib/actionGrantForm": { actionGrantChoices }, "@/lib/db": { getDb: () => context.db },
  });
  const values = { id: template.id, label: "Synthetic agent", prompt, handles: ["research"], model: template.model.model, maxTurns: "10", timeoutMinutes: "5", perRunUsd: "1", dailyUsd: "5", newSkillName: "synthetic-skill", newSkillDescription: "Use when: reviewing ordinary changes", newSkillContent: "## Checklist\n- Check ordinary code changes carefully." };
  return { actions, values, skills, definitions, writes: () => ({ skillWrites, agentWrites }), failNextSave: () => { failSave = true; }, loseSkillResponse: () => { loseResponse = true; } };
}

it("the task form shows the Model select with the agent's model first and the catalog by provider, only when it is given models", async () => {
  const field = { Field: (props: any) => createElement("label", null, props.label, props.children) };
  const panel = await source("../../../packages/ui/src/tasks/ModelPanel.tsx", { "../components/Field": field });
  const components = await source("../../../packages/ui/src/tasks/TaskForm.tsx", {
    react: { useActionState: () => [null, () => {}, false], useState: (value: unknown) => [value, () => {}] },
    "next/link": { __esModule: true, default: (props: any) => createElement("a", props) }, "../components/Field": field, "./TaskContentFields": { TaskContentFields: (props: any) => createElement("div", null, props.sideTop, props.sideBottom) }, ...TEST_SUITE_PARTS, "../lib/missingTaskFields": { missingTaskFields: () => ({}) }, "./GuideFields": { GuideFields: () => null }, ...OTHER_PANELS, "./ApprovalPanel": { ApprovalPanel: () => null }, "./ModelPanel": panel, "@powerloom/core/src/tasks/taskActions": { actionLabel: core.actionLabel },
  });
  const props = { action: async () => ({ ok: true as const, message: "" }), values: { ...core.NEW_TASK_VALUES, model: "gpt-6.1-sol" }, types: ["research"], repos: [], cancelHref: "/tasks", searchPbi: async () => [] };
  const models = core.modelPickerOf({ research: "claude-opus-5-5" });
  const html = renderToStaticMarkup(components.TaskForm({ ...props, models }));

  assert.match(html, /<select name="model"/);
  assert.match(html, /<option value="">Agent(&#x27;|')s model \(Claude Opus 5\.5\)<\/option>/);
  assert.match(html, /<optgroup label="Claude">/);
  assert.match(html, /<optgroup label="Codex">/);
  assert.match(html, /<option value="gpt-6\.1-sol" selected="">GPT-6\.1 Sol \(Codex\)<\/option>/);
  assert.doesNotMatch(renderToStaticMarkup(components.TaskForm(props)), /name="model"/);
});

it("the web New task form sends the chosen model to task_create, and none for the agent's own", async () => {
  const sent: any[] = [];
  const actions = await source("../app/tasks/new/actions.ts", {
    "@powerloom/core": core, "next/cache": { revalidatePath() {} }, "next/navigation": { redirect() { throw new Redirect(); }, unstable_rethrow(error: unknown) { if (error instanceof Redirect) throw error; } },
    "@/lib/currentVault": { requireVault: async () => "synthetic" }, "@/lib/formFields": { formText: (data: FormData, key: string) => String(data.get(key) ?? "").trim() || null, readUploads: async () => [] },
    "@/lib/items": { itemPath: () => "/tasks/task-1" },
    "@/lib/actionContext": { webActionContext: () => ({}), runWebAction: async (command: core.Action<unknown, unknown>, input: any) => {
      sent.push(command.input.parse(input));
      return { ok: true, value: { taskId: "task-1", pbiId: null } };
    } },
  });
  const base = { title: "Why", description: "Find out", type: "research" };

  for (const model of ["gpt-6.1-sol", ""]) {
    await assert.rejects(actions.saveTaskAction(null, form({ ...base, model })), Redirect);
  }

  assert.deepEqual(sent.map((input) => input.model), ["gpt-6.1-sol", null]);
  assert.deepEqual(sent.map((input) => input.effort), [null, null]);
});

it("the web New task form sends the typed PC checkout to task_create, and none for an empty field", async () => {
  const sent: any[] = [];
  const actions = await source("../app/tasks/new/actions.ts", {
    "@powerloom/core": core, "next/cache": { revalidatePath() {} }, "next/navigation": { redirect() { throw new Redirect(); }, unstable_rethrow(error: unknown) { if (error instanceof Redirect) throw error; } },
    "@/lib/currentVault": { requireVault: async () => "synthetic" }, "@/lib/formFields": { formText: (data: FormData, key: string) => String(data.get(key) ?? "").trim() || null, readUploads: async () => [] },
    "@/lib/items": { itemPath: () => "/tasks/task-1" },
    "@/lib/actionContext": { webActionContext: () => ({}), runWebAction: async (command: core.Action<unknown, unknown>, input: any) => {
      sent.push(command.input.parse(input));

      return { ok: true, value: { taskId: "task-1", pbiId: null } };
    } },
  });
  const base = { title: "Why", description: "Find out", type: "research" };

  for (const pcCheckout of [" D:\\Projects\\Repo\\.claude\\worktrees\\feature-x ", ""]) {
    await assert.rejects(actions.saveTaskAction(null, form({ ...base, pcCheckout })), Redirect);
  }

  assert.deepEqual(sent.map((input) => input.pcCheckout), ["D:\\Projects\\Repo\\.claude\\worktrees\\feature-x", null]);
});

it("the task form offers the PC checkout field for a task now of an agent type, not for docs or a schedule", async () => {
  const field = { Field: (props: any) => createElement("label", null, props.label, props.children) };
  const checkout = await source("../../../packages/ui/src/tasks/PcCheckoutField.tsx", { "../components/Field": field });
  const components = await source("../../../packages/ui/src/tasks/TaskForm.tsx", {
    react: { useActionState: () => [null, () => {}, false], useState: (value: unknown) => [value, () => {}] },
    "next/link": { __esModule: true, default: (props: any) => createElement("a", props) }, "../components/Field": field, "./TaskContentFields": { TaskContentFields: (props: any) => createElement("div", null, props.sideTop, props.sideBottom) }, ...TEST_SUITE_PARTS, "../lib/missingTaskFields": { missingTaskFields: () => ({}) }, "./GuideFields": { GuideFields: () => null }, ...OTHER_PANELS, "./PcCheckoutField": checkout, "./ApprovalPanel": { ApprovalPanel: () => null }, "./ModelPanel": { ModelPanel: () => null }, "@powerloom/core/src/tasks/taskActions": { actionLabel: core.actionLabel },
  });
  const props = { action: async () => ({ ok: true as const, message: "" }), types: ["research", "docs"], repos: [], cancelHref: "/tasks", searchPbi: async () => [] };
  const render = (values: core.TaskFormValues) => renderToStaticMarkup(components.TaskForm({ ...props, values }));

  assert.match(render({ ...core.NEW_TASK_VALUES, pcCheckout: "D:/Projects/Repo" }), /name="pcCheckout" value="D:\/Projects\/Repo"/);
  assert.doesNotMatch(render({ ...core.NEW_TASK_VALUES, type: "docs" }), /name="pcCheckout"/);
  assert.doesNotMatch(render({ ...core.NEW_TASK_VALUES, cron: "0 7 * * 1" }), /name="pcCheckout"/);
});

it("create and update preflight reject invalid agent input before creating a skill", async () => {
  const created = await agentFixture();
  assert.equal((await created.actions.createAgentServerAction(null, form({ ...created.values, prompt: "short" }))).ok, false);
  assert.deepEqual(created.writes(), { skillWrites: 0, agentWrites: 0 });
  const updated = await agentFixture(true);
  assert.equal((await updated.actions.saveAgentAction(null, form({ ...updated.values, maxTurns: "0" }))).ok, false);
  assert.equal((await updated.actions.saveAgentAction(null, form({ ...updated.values, skills: ["unknown-skill"] }))).ok, false);
  assert.deepEqual(updated.writes(), { skillWrites: 0, agentWrites: 0 });
});

for (const existing of [false, true]) it(`combined ${existing ? "update" : "create"} recovers after skill publication and a later save failure`, async () => {
  const f = await agentFixture(existing);
  f.failNextSave();
  const action = existing ? f.actions.saveAgentAction : f.actions.createAgentServerAction;
  const refusal = await action(null, form(f.values));
  assert.equal(refusal.ok, false);
  assert.match(refusal.message, /synthetic save failed.*retrying will reuse/);
  const original = f.skills.get("synthetic-skill");
  if (existing) assert.equal((await action(refusal, form(f.values))).ok, true);
  else await assert.rejects(action(refusal, form(f.values)), Redirect);
  assert.deepEqual(f.writes(), { skillWrites: 1, agentWrites: 1 });
  assert.equal(f.skills.get("synthetic-skill"), original);
  assert.deepEqual(f.definitions.get(f.values.id)?.skills, ["synthetic-skill"]);
});

it("a changed skill after a partial save refuses retry without overwriting unrelated content", async () => {
  const f = await agentFixture();
  f.failNextSave();
  await f.actions.createAgentServerAction(null, form(f.values));
  f.skills.set("synthetic-skill", "Unrelated changed skill content");
  const result = await f.actions.createAgentServerAction(null, form(f.values));
  assert.equal(result.ok, false);
  assert.match(result.message, /exists already/);
  assert.equal(f.skills.get("synthetic-skill"), "Unrelated changed skill content");
  assert.deepEqual(f.writes(), { skillWrites: 1, agentWrites: 0 });
});

it("a lost skill-publication response reuses the persisted identical result", async () => {
  const f = await agentFixture();
  f.loseSkillResponse();
  await assert.rejects(f.actions.createAgentServerAction(null, form(f.values)), Redirect);
  assert.deepEqual(f.writes(), { skillWrites: 1, agentWrites: 1 });
});

for (const ownedCount of [1, 5001]) it(`web and shared read totals keep ${ownedCount} owned records beyond 5,000 unrelated records`, async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "web-usage-selection-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const from = new Date(Date.now() - 60_000), now = new Date();
  const ids = Array.from({ length: ownedCount }, (_, i) => String(i + 1));
  const record = (runId: string, startedAt: Date, complete = true): UsageRecord => ({ runId, labels: { agent: "worker" }, startedAt, endedAt: startedAt, durationMs: 1000, turns: 1, outcome: "success", error: null, inputTokens: 10, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 40, costUsd: 5, providerCostUsd: null, accountingComplete: complete, models: [], subscription: [] });
  const records = [...ids.map((id, i) => record(id, from, i !== ownedCount - 1)), ...Array.from({ length: 5001 }, (_, i) => record(`other-${i}`, now))];
  await writeFile(join(folder, "usage.jsonl"), records.map((row) => JSON.stringify(row)).join("\n"));
  const usage = new JsonlUsageStore(folder);
  const builder: any = { from() { return this; }, leftJoin() { return this; }, where() { return this; }, groupBy: async () => [], then(resolve: (value: unknown) => unknown) { return Promise.resolve(ids.map((id) => ({ id: Number(id), stage: "worker", startedAt: from, endedAt: new Date(from.getTime() + 2000) }))).then(resolve); } };
  const db = { select: () => builder, execute: async () => ({ rows: [] }) } as unknown as core.ActionContext["db"];
  const expected = { runs: ownedCount, tokens: ownedCount * 100, costUsd: ownedCount * 5, durationMs: ownedCount * 2000, workingMs: ownedCount * 1000, accountingComplete: false };
  assert.deepEqual(await core.loadRunTotals(usage, ids.map((id) => ({ id: Number(id), startedAt: from, endedAt: new Date(from.getTime() + 2000) }))), expected);
  assert.deepEqual((await core.loadAgentTotals(db, usage, from, "synthetic")).get("worker"), expected);
  const summary = await core.runAction(getUsageSummaryAction, { db, usage } as unknown as core.ActionContext, { vault: "synthetic", period: "1h" });
  assert.ok(summary.ok);
  assert.deepEqual(summary.value.total, expected);
  const activity = await source("./agentActivity.ts", {
    "@powerloom/core": core, "./db": { getDb: () => db }, "./usage": { getUsageStore: () => usage },
    "./vaultRuns": { runInVault: () => undefined, vaultRunIds: async () => new Set(ids) },
  });
  const daily = await activity.loadDailyActivity(from, now, "synthetic");
  assert.equal(daily.reduce((sum: number, day: any) => sum + (day.costByAgent.worker ?? 0), 0), expected.costUsd);
  assert.equal(daily.reduce((sum: number, day: any) => sum + (day.tokensByAgent.worker ?? 0), 0), expected.tokens);
  assert.equal(daily.reduce((sum: number, day: any) => sum + (day.durationMsByAgent.worker ?? 0), 0), expected.workingMs);
  assert.ok(daily.some((day: any) => day.accountingComplete === false));
  const agent = (await activity.loadAgentActivity(from, "synthetic")).get("worker");
  assert.equal(agent.finishedRuns, expected.runs);
  assert.equal(agent.costUsd, expected.costUsd);
  assert.equal(agent.tokens, expected.tokens);
  assert.equal(agent.durationMs, expected.workingMs);
  assert.equal(agent.accountingComplete, false);
  assert.deepEqual(await core.loadRunTotals(usage, []), { runs: 0, tokens: 0, costUsd: 0, durationMs: 0, workingMs: 0 });
});

const COORDINATOR_TOOLS = { key: "coordinatorTools", label: "Coordinator tools", description: "Reads the budget its run works within" };
// Local imports a rendered section does not use (other fields, the actions): every export renders nothing.
const UNUSED_LOCAL = new Proxy({}, { get: () => () => null });

// A system agent the store ships, so a new agent's template and the Config form offer the shared switches.
function shippedAgent(): AgentDefinition {
  return {
    id: "research", label: "Research", description: "", enabled: true, schedule: null, origin: "builtin",
    model: { provider: "claude", model: "sonnet" }, limits: { maxTurns: 10, timeoutMinutes: 1 }, budgets: { perRunUsd: 1, dailyUsd: 1 },
    capabilities: { webAccess: false, integrations: { readRepos: true } }, skills: [], options: {}, canAssign: [], handles: ["research"], waitFor: [], optionSpecs: [],
    integrationSpecs: [{ key: "readRepos", label: "Read repos", description: "" }, COORDINATOR_TOOLS],
  };
}

// The form's first save: agent.create redirects a new agent to its Config page; an existing one is saved with agent.update.
async function firstSave(f: Awaited<ReturnType<typeof agentFixture>>, existing: boolean, values: Record<string, string | string[]>): Promise<void> {
  if (existing) {
    assert.equal((await f.actions.saveAgentAction(null, form(values))).ok, true);
    return;
  }

  await assert.rejects(f.actions.createAgentServerAction(null, form(values)), Redirect);
}

// The stored agent after each of two identical Config saves.
async function saveTwice(f: Awaited<ReturnType<typeof agentFixture>>, values: Record<string, string | string[]>): Promise<AgentDefinition[]> {
  const saved: AgentDefinition[] = [];

  for (let save = 0; save < 2; save++) {
    assert.equal((await f.actions.saveAgentAction(null, form(values))).ok, true);
    saved.push(f.definitions.get(f.values.id)!);
  }

  return saved;
}

function withLocalStubs(ports: Record<string, unknown>): Record<string, unknown> {
  const local = (id: string) => id.startsWith("@/") || id.startsWith(".");

  return new Proxy(ports, { has: (target, id) => id in target || local(String(id)), get: (target, id) => target[id as string] ?? UNUSED_LOCAL });
}

// The Config page's actual Access section, session chips and skills field, rendered for one agent.
async function configSections(agent: AgentDefinition): Promise<string> {
  const switchField = await source("../../../packages/ui/src/components/SwitchField.tsx", {});
  const page = await source("../app/agents/[agent]/config/AgentForm.tsx", withLocalStubs({ react: { useActionState: () => [null, () => {}, false], useState: (value: unknown) => [value, () => {}] }, "@/components/SwitchField": switchField }));
  const sessions = await source("../app/agents/[agent]/config/AgentSessionsField.tsx", {});
  const skills = await source("../app/agents/[agent]/config/SkillsField.tsx", { react: { useState: (value: unknown) => [value, () => {}] }, "./AddSkillMenu": { AddSkillMenu: () => null } });
  const startable = [{ id: "worker", label: "Worker" }];
  const catalog = { skills: [], missingFolders: [] };
  const sections = [page.AccessSection({ agent }), sessions.AgentSessionsField({ agent, startable }), skills.SkillsField({ agentId: agent.id, selected: ["coordinator-notes"], catalog, folders: [] })];

  return renderToStaticMarkup(createElement("form", null, ...sections));
}

for (const existing of [false, true]) it(`the Config form saves Coordinator tools on and off for ${existing ? "an existing custom" : "a new"} agent, and the same form saved again changes nothing`, async () => {
  const f = await agentFixture(existing, [shippedAgent()]);
  const off = { ...f.values, newSkillName: "" };
  const on = { ...off, "integration:coordinatorTools": "on" };

  await firstSave(f, existing, on);
  const first = f.definitions.get(f.values.id)!;
  const savedOn = await saveTwice(f, on);
  const savedOff = await saveTwice(f, off);

  assert.equal(first.capabilities.integrations.coordinatorTools, true);
  assert.deepEqual(savedOn.map((agent) => agent.capabilities.integrations.coordinatorTools), [true, true]);
  assert.deepEqual(savedOn[1], savedOn[0]);
  assert.deepEqual(savedOff.map((agent) => agent.capabilities.integrations.coordinatorTools), [false, false]);
  assert.deepEqual(savedOff[1], savedOff[0]);
  assert.deepEqual([savedOn[0]!.skills, savedOn[0]!.canStartAgents], [[], []]);
});

it("the Config page shows Coordinator tools as a switch of its own, apart from the agents it may start and its skills", async () => {
  const f = await agentFixture(true, [shippedAgent()]);
  const agent = f.definitions.get(f.values.id)!;
  const granted = { ...agent, capabilities: { ...agent.capabilities, integrations: { ...agent.capabilities.integrations, coordinatorTools: true } } };

  const html = await configSections(agent);
  const grantedHtml = await configSections(granted);

  assert.match(html, /<label class="switch-field"><input type="checkbox" name="integration:coordinatorTools"\/><span class="switch-knob" aria-hidden="true"><\/span><span class="switch-text">Coordinator tools<small>/);
  assert.match(grantedHtml, /<input type="checkbox" name="integration:coordinatorTools" checked=""\/>/);
  assert.match(html, /<input type="checkbox" name="canStartAgents" value="worker"\/>/);
  assert.match(html, /<input type="hidden" name="skills" value="coordinator-notes"\/>/);
  assert.deepEqual(["integration:coordinatorTools", "canStartAgents", "skills"].map((name) => html.split(`name="${name}"`).length - 1), [1, 1, 1]);
});
