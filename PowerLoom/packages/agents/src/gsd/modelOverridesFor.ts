import { roleModel, type ModelRole } from "@agenttools/config";

/** GSD's `model_overrides` for a run on `provider`: each sub-agent gets the model that fills its role for that provider (the catalog says which).
 *  A provider with no model for a role leaves that sub-agent out, so it takes the run's own. */
export function modelOverridesFor(provider: string, roles: Record<string, ModelRole>): Record<string, string> {
  return Object.fromEntries(Object.entries(roles).flatMap(([agent, role]) => modelOfRole(provider, agent, role)));
}

function modelOfRole(provider: string, agent: string, role: ModelRole): [string, string][] {
  const model = roleModel(provider, role);

  return model ? [[agent, model]] : [];
}
