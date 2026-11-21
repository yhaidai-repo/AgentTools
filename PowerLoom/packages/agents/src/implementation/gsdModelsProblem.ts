import { modelCatalog, type CatalogModel } from "@agenttools/config";
import { unlistedModelProblem } from "@powerloom/core";

const ROLES = ["executor", "verifier"] as const;
const CODEX = "openai-codex";

/** Why a task's `data.gsdModels` can't run on a run of `provider`: a model the catalog doesn't list, one of another provider (GSD's sub-agents run on the run's runtime), or any model on a Codex run, whose GSD runtime ignores per-sub-agent models (the runner drops them). Null when it has none or all are fine. */
export function gsdModelsProblem(taskData: unknown, provider: string, catalog: CatalogModel[] = modelCatalog()): string | null {
  const chosen = (taskData as { gsdModels?: Record<string, unknown> } | null)?.gsdModels ?? {};
  const set = ROLES.filter((role) => typeof chosen[role] === "string" && chosen[role]);

  if (set.length > 0 && provider === CODEX) {
    return `gsdModels sets ${set.join(" and ")}, but the Codex GSD runtime ignores per-sub-agent models, so it would run on the run's own model: remove gsdModels or run the task on a Claude model`;
  }

  const problems = ROLES.map((role) => roleProblem(role, chosen[role], provider, catalog));

  return problems.find((problem) => problem !== null) ?? null;
}

function roleProblem(role: string, model: unknown, provider: string, catalog: CatalogModel[]): string | null {
  if (typeof model !== "string" || !model) {
    return null;
  }

  const unlisted = unlistedModelProblem(model, catalog);

  if (unlisted) {
    return `gsdModels ${role}: ${unlisted}`;
  }

  return catalog.find((entry) => entry.model === model)?.provider === provider ? null : `gsdModels ${role}: model "${model}" isn't a model of ${provider}, and this run's GSD sub-agents run on it`;
}
