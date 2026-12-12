import type { AgentDefinition } from "@agenttools/config";
import { localItem } from "@powerloom/db";
import { eq } from "drizzle-orm";
import { runAction } from "../actions/runAction";
import { updateAgentAction } from "../actions/updateAgentAction";
import { isHumanTaskData } from "../humanTasks";
import type { ActionContext } from "../models/ActionContext";
import type { ActionMessage } from "../models/ActionMessage";
import type { AgentBudgetTarget } from "../models/AgentBudgetTarget";
import type { AgentOptionTarget } from "../models/AgentOptionTarget";
import type { HumanStepTarget } from "../models/HumanStepTarget";
import { isOpen } from "../tasks/items";
import { formText } from "./formFields";

interface NamedTarget<T> {
  target: T;
  agent: AgentDefinition;
}

// A person saves the option a task's step names, in the task itself: the agent and the option are the step's, the value
// is the person's (they may change the proposed one).
export async function saveAgentOptionFromForm(context: ActionContext, form: FormData): Promise<ActionMessage> {
  const named = await namedTarget<AgentOptionTarget>(context, form, "agent.option");

  if ("message" in named) {
    return named;
  }

  const key = String(form.get("key") ?? "");
  const value = Number(formText(form, "value"));
  const spec = named.agent.optionSpecs.find((candidate) => candidate.key === key);

  if (key !== named.target.key || !spec) {
    return { ok: false, message: "This step does not change that option." };
  }

  if (!Number.isFinite(value)) {
    return { ok: false, message: "Enter a number." };
  }

  const saved = await runAction(updateAgentAction, context, { id: named.agent.id, options: { [key]: value } });

  return saved.ok ? { ok: true, message: `Saved: ${spec.label} of ${named.agent.label} is ${value}.` } : { ok: false, message: saved.error };
}

// The same for the budgets in dollars: a field left empty keeps that budget as the agent has it.
export async function saveAgentBudgetFromForm(context: ActionContext, form: FormData): Promise<ActionMessage> {
  const named = await namedTarget<AgentBudgetTarget>(context, form, "agent.budget");

  if ("message" in named) {
    return named;
  }

  const perRunUsd = dollarsOf(form, "perRunUsd", named.agent.budgets.perRunUsd);
  const dailyUsd = dollarsOf(form, "dailyUsd", named.agent.budgets.dailyUsd);

  if (perRunUsd === null || dailyUsd === null) {
    return { ok: false, message: "Enter the budgets in dollars." };
  }

  const saved = await runAction(updateAgentAction, context, { id: named.agent.id, budgets: { perRunUsd, dailyUsd } });

  return saved.ok ? { ok: true, message: `Saved: budgets of ${named.agent.label} are $${perRunUsd} per run and $${dailyUsd} per day.` } : { ok: false, message: saved.error };
}

function dollarsOf(form: FormData, name: string, current: number): number | null {
  const text = formText(form, name);
  const value = text === null ? current : Number(text);

  return Number.isFinite(value) && value >= 0 ? value : null;
}

// The agent target of the step the form names, when a person saves it from the open task that holds that step.
async function namedTarget<T extends AgentOptionTarget | AgentBudgetTarget>(context: ActionContext, form: FormData, setting: T["setting"]): Promise<NamedTarget<T> | ActionMessage> {
  if (context.actor !== "human") {
    return { ok: false, message: "Only a person saves this from the task." };
  }

  const target = await stepTargetOf(context, String(form.get("itemId") ?? ""), Number(form.get("stepIndex")));

  if (target?.setting !== setting || target.agentId !== String(form.get("agentId") ?? "")) {
    return { ok: false, message: "This task has no such step." };
  }

  const agent = await context.agents?.get(target.agentId);

  return agent ? { target: target as T, agent } : { ok: false, message: `Agent ${target.agentId} not found.` };
}

async function stepTargetOf(context: ActionContext, itemId: string, stepIndex: number): Promise<HumanStepTarget | null> {
  const [item] = await context.db.select({ kind: localItem.kind, status: localItem.status, assignee: localItem.assignee, data: localItem.data }).from(localItem).where(eq(localItem.id, itemId));
  const isOpenTask = item !== undefined && item.kind === "human" && item.assignee === "human" && isOpen(item);

  return isOpenTask && isHumanTaskData(item.data) ? item.data.steps[stepIndex]?.target ?? null : null;
}
