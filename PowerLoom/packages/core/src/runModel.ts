import { modelCatalog, type AgentDefinition, type CatalogModel } from "@agenttools/config";
import { z } from "zod";
import { providerOfModel } from "./agents/modelProvider";
import type { RunModel } from "./models/RunModel";

export const RUN_MODEL_EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;

export const runModelSchema = z.object({
  model: z.string().trim().min(1).describe("A model of the catalog (agent_list shows the agents' own); the provider follows it"),
  effort: z.enum(RUN_MODEL_EFFORTS).optional().describe("Reasoning effort; left out: the agent's own only when the model is the agent's own, else the SDK's default"),
});

/** The model chosen on a task's `data`; null when it has none or holds one that can't be read (taskModelProblem says which). */
export function runModelOf(data: unknown): RunModel | null {
  const parsed = runModelSchema.safeParse(storedRunModel(data));

  return parsed.success ? parsed.data : null;
}

/** Why a task's chosen model can't run: unreadable, or not in the catalog. Null for a task without one. */
export function taskModelProblem(data: unknown, catalog: CatalogModel[] = modelCatalog()): string | null {
  const stored = storedRunModel(data);

  if (stored === undefined || stored === null) {
    return null;
  }

  const chosen = runModelOf(data);

  return chosen === null ? "the task's model setting (data.runModel) can't be read: it needs a model and an optional effort" : unlistedModelProblem(chosen.model, catalog);
}

/** A model the catalog doesn't list is never run, whoever asks: the catalog is where models and their providers are defined. */
export function unlistedModelProblem(model: string, catalog: CatalogModel[] = modelCatalog()): string | null {
  return catalog.some((entry) => entry.model === model) ? null : `model "${model}" isn't in the catalog: ${catalog.map((entry) => entry.model).join(", ")}`;
}

/** The agent as a task runs it: the task's chosen model (its provider from the catalog) in place of the agent's own. A task with none leaves the agent as it is. */
export function withTaskModel(agent: AgentDefinition, data: unknown, catalog: CatalogModel[] = modelCatalog()): AgentDefinition {
  const chosen = runModelOf(data);

  if (chosen === null) {
    return agent;
  }

  const provider = providerOfModel(chosen.model, agent.model.provider, catalog);
  const effort = chosen.effort ?? (chosen.model === agent.model.model ? agent.model.effort : undefined);

  return { ...agent, model: { provider, model: chosen.model, ...(effort ? { effort } : {}) } };
}

function storedRunModel(data: unknown): unknown {
  return (data as { runModel?: unknown } | null)?.runModel;
}
