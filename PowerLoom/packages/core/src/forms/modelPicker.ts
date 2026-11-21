import { modelCatalog, type CatalogModel } from "@agenttools/config";
import type { ModelOptionGroup } from "../models/ModelOptionGroup";
import type { ModelPicker } from "../models/ModelPicker";

const PROVIDER_NAMES: Record<string, string> = { anthropic: "Claude", "openai-codex": "Codex" };
const AGENT_MODEL = "Agent's model";

/** The Model select of a New task form, shared by Flow's and the web app's: every catalog model grouped by provider with the catalog's
 *  labels, and for each task type (`agentModelByType`: the model id of the agent that takes it) the first option, "Agent's model (label)".
 *  A model the catalog doesn't list is named by its id. */
export function modelPickerOf(agentModelByType: Record<string, string>, catalog: CatalogModel[] = modelCatalog()): ModelPicker {
  return {
    groups: groupsOf(catalog),
    defaultLabels: Object.fromEntries(Object.entries(agentModelByType).map(([type, model]) => [type, `${AGENT_MODEL} (${labelOf(model, catalog)})`])),
    fallbackLabel: AGENT_MODEL,
  };
}

function groupsOf(catalog: CatalogModel[]): ModelOptionGroup[] {
  const providers = [...new Set(catalog.map((entry) => entry.provider))];

  return providers.map((provider) => ({
    label: PROVIDER_NAMES[provider] ?? provider,
    options: catalog.filter((entry) => entry.provider === provider).map((entry) => ({ value: entry.model, label: entry.label })),
  }));
}

function labelOf(model: string, catalog: CatalogModel[]): string {
  return catalog.find((entry) => entry.model === model)?.label ?? model;
}
