import { effectNameOf, findAction, type ActionEffectName } from "@powerloom/core";

/** Null when there is no built-in action of that name. */
export function builtInEffectOf(actionName: string): ActionEffectName | null {
  const action = findAction(actionName);

  return action ? effectNameOf(action) : null;
}
