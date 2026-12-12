import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { ActionContext } from "../models/ActionContext";
import { saveAgentBudgetFromForm, saveAgentOptionFromForm } from "./stepTargetForms";

function task(...targets: unknown[]) {
  const steps = targets.map((target) => ({ action: "Do it", source: "powerloom", resource: "x", query: null, timeRange: null, reportBack: "done", target }));

  return { kind: "human", assignee: "human", status: "open", data: { why: "w", solves: "s", steps } };
}

const OPTION = { setting: "agent.option", agentId: "better-refinement", key: "maxTasksPerPbi", value: 25 };
const BUDGET = { setting: "agent.budget", agentId: "better-refinement", perRunUsd: 8, dailyUsd: null };

function fixture(item: unknown = task(OPTION, BUDGET), actor = "human") {
  let definition: AgentDefinition = {
    id: "better-refinement", label: "Better Refinement", description: "", enabled: true, schedule: null,
    model: { provider: "claude", model: "sonnet" }, limits: { maxTurns: 10, timeoutMinutes: 1 }, budgets: { perRunUsd: 5, dailyUsd: 20 },
    capabilities: { webAccess: false, integrations: {} }, skills: [], options: { maxTasksPerPbi: 15 }, canAssign: [], handles: ["research"], waitFor: [],
    optionSpecs: [{ key: "maxTasksPerPbi", label: "Agent tasks per PBI", description: "", min: 1, max: 100 }], integrationSpecs: [], prompt: "v1", promptVersion: 1,
  };
  const context = {
    actor,
    skills: { names: async () => [] },
    agents: {
      get: async () => structuredClone(definition),
      list: async () => [structuredClone(definition)],
      save: async (next: AgentDefinition) => { definition = structuredClone(next); },
    },
    db: { select: () => ({ from: () => ({ where: async () => (item ? [item] : []) }) }) },
  } as unknown as ActionContext;

  return { context, definition: () => definition };
}

function formOf(fields: Record<string, string>): FormData {
  const form = new FormData();

  Object.entries(fields).forEach(([name, value]) => form.append(name, value));

  return form;
}

const optionForm = (overrides: Record<string, string> = {}) => formOf({ itemId: "HT-1", stepIndex: "0", agentId: "better-refinement", key: "maxTasksPerPbi", value: "25", ...overrides });
const budgetForm = (overrides: Record<string, string> = {}) => formOf({ itemId: "HT-1", stepIndex: "1", agentId: "better-refinement", perRunUsd: "8", dailyUsd: "", ...overrides });

describe("saveAgentOptionFromForm", () => {
  it("saves the option the step names with the value of the form", async () => {
    const f = fixture();

    const saved = await saveAgentOptionFromForm(f.context, optionForm({ value: "30" }));

    assert.deepEqual(saved, { ok: true, message: "Saved: Agent tasks per PBI of Better Refinement is 30." });
    assert.equal(f.definition().options.maxTasksPerPbi, 30);
  });

  it("refuses an agent that is not a person", async () => {
    const f = fixture(task(OPTION), "agent:coordinator");

    assert.deepEqual(await saveAgentOptionFromForm(f.context, optionForm()), { ok: false, message: "Only a person saves this from the task." });
    assert.equal(f.definition().options.maxTasksPerPbi, 15);
  });

  it("refuses an option the step does not name", async () => {
    const f = fixture();

    const saved = await saveAgentOptionFromForm(f.context, optionForm({ key: "maxDepth" }));

    assert.equal(saved.ok, false);
    assert.equal(f.definition().options.maxTasksPerPbi, 15);
  });

  it("refuses another agent, another step and a closed task", async () => {
    const wrongAgent = await saveAgentOptionFromForm(fixture().context, optionForm({ agentId: "research" }));
    const wrongStep = await saveAgentOptionFromForm(fixture().context, optionForm({ stepIndex: "1" }));
    const closed = await saveAgentOptionFromForm(fixture({ ...task(OPTION), status: "done" }).context, optionForm());

    assert.deepEqual([wrongAgent.ok, wrongStep.ok, closed.ok], [false, false, false]);
  });

  it("answers a value the agent refuses as the message", async () => {
    const saved = await saveAgentOptionFromForm(fixture().context, optionForm({ value: "500" }));

    assert.equal(saved.ok, false);
  });
});

describe("saveAgentBudgetFromForm", () => {
  it("keeps the daily budget when its field is empty", async () => {
    const f = fixture();

    const saved = await saveAgentBudgetFromForm(f.context, budgetForm());

    assert.deepEqual(saved, { ok: true, message: "Saved: budgets of Better Refinement are $8 per run and $20 per day." });
    assert.deepEqual(f.definition().budgets, { perRunUsd: 8, dailyUsd: 20 });
  });

  it("refuses a negative amount", async () => {
    const saved = await saveAgentBudgetFromForm(fixture().context, budgetForm({ perRunUsd: "-1" }));

    assert.deepEqual(saved, { ok: false, message: "Enter the budgets in dollars." });
  });

  it("refuses a step that is not a budget", async () => {
    const saved = await saveAgentBudgetFromForm(fixture().context, budgetForm({ stepIndex: "0" }));

    assert.equal(saved.ok, false);
  });
});
