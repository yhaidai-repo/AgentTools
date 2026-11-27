import assert from "node:assert/strict";
import { actionGrantKey, type AgentDefinition } from "@agenttools/config";
import type { ActionCall, ActionHost, LoadedAction, Outcome } from "@powerloom/actions";
import { declarationOf, listedUserAction, type UserAction } from "@powerloom/core";
import { AGENT_DEFAULTS } from "../../agentDefaults";
import { depsOf } from "../../toolset/catalog/standIns";
import { userActionOf } from "../userActionOf";
import { loadedEcho } from "./loadedEcho";
import type { Ran } from "./models/Ran";

/** A loaded action as the registry offers it, its process a stub that starts as a real one does, keeps what each started
 *  call was given and answers as `script`. */
export function actionOf(vault: string, changes: Partial<LoadedAction["manifest"]> = {}, ran: Ran[] = [], script: (host: ActionHost, call: ActionCall) => Promise<Outcome<unknown>> = async () => ({ ok: true, value: "echoed" })): UserAction {
  const action = userActionOf(vault, loadedEcho({ name: "user-echo", ...changes }), (host) => ({
    run: async (_script, call, options) => {
      const start = await options?.onStarted?.();

      if (start && !start.ok) {
        return { outcome: start, log: "", stderr: "" };
      }

      ran.push({ host, call });

      return { outcome: await script(host, call), log: "", stderr: "" };
    },
  }));

  assert.ok(action.ok);

  return action.value;
}

/** The same action where its process can't start (DevHub down, its build gone): no call reaches the script. */
export function neverStarting(vault: string, changes: Partial<LoadedAction["manifest"]> = {}): UserAction {
  const action = userActionOf(vault, loadedEcho({ name: "user-echo", ...changes }), () => ({ run: async () => ({ outcome: { ok: false, error: "DevHub doesn't answer." }, log: "", stderr: "" }) }));

  assert.ok(action.ok);

  return action.value;
}

export function agentOf(id: string): AgentDefinition {
  return AGENT_DEFAULTS.find((agent) => agent.id === id)!;
}

/** The agent as a person's grant of the action leaves it, as the action declared itself then. */
export function granting(agent: AgentDefinition, vault: string, action: UserAction): AgentDefinition {
  const key = actionGrantKey(vault, action.name);

  return { ...agent, capabilities: { ...agent.capabilities, integrations: { ...agent.capabilities.integrations, [key]: true }, actionGrants: { [key]: declarationOf(listedUserAction(action)) } } };
}

/** The agent as it is stored when a tool is called. */
export function storing(stored: () => AgentDefinition | null) {
  return { config: { get: async () => stored() } };
}

export function loadingDeps(loaded: UserAction[], more: Record<string, unknown> = {}) {
  const ready = async () => ({ ok: true as const, value: { actions: loaded, errors: [] } });

  return depsOf({ userActions: { of: ready, within: ready, preload: () => {} }, ...more });
}
