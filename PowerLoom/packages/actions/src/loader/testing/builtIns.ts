import type { CalledActionEffect } from "../../models/CalledActionEffect";
import type { ActionLookup } from "../models/ActionLookup";

export function builtIns(more: Record<string, CalledActionEffect> = {}): ActionLookup {
  const actions = new Map<string, CalledActionEffect>(
    Object.entries({ "pbi.read": "read", "pbi.update": "write", "pbi.delete": "destructive", ...more }) as [string, CalledActionEffect][],
  );

  return { effectOf: (name) => actions.get(name) ?? null };
}
