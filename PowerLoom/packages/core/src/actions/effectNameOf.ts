import type { Action } from "../models/Action";
import type { ActionEffectName } from "../models/ActionEffectName";

export function effectNameOf(action: Pick<Action<unknown, unknown>, "effect">): ActionEffectName {
  return action.effect ?? "write";
}
