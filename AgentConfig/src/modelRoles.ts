import { modelCatalog } from "./catalog";
import type { CatalogModel } from "./models/CatalogModel";
import type { ModelRole } from "./models/ModelRole";

export const MODEL_ROLES: readonly ModelRole[] = ["strong", "fast"];

// The model that fills each role for a provider's runs. Codex has one fast pick, the cheaper of its two catalog models per
// AgentUsage prices.json (gpt-6.1-sol, $2 / $10 per MTok against gpt-6-astra's $10 / $50), which is also its strong one.
const ROLE_MODELS: Record<string, Record<ModelRole, string>> = {
  anthropic: { strong: "claude-opus-5-5", fast: "claude-haiku-5-5" },
  // The Codex GSD runtime currently ignores per-sub-agent models (the runner drops model_overrides), so these only name the picks.
  "openai-codex": { strong: "gpt-6.1-sol", fast: "gpt-6.1-sol" },
};

/** The catalog model that fills `role` for the provider, or null for a provider with no roles or one whose pick the catalog doesn't list. */
export function roleModel(provider: string, role: ModelRole, catalog: CatalogModel[] = modelCatalog()): string | null {
  const model = ROLE_MODELS[provider]?.[role];

  return model && catalog.some((entry) => entry.provider === provider && entry.model === model) ? model : null;
}
