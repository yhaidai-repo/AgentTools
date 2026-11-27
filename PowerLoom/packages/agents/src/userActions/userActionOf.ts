import type { LoadedAction } from "@powerloom/actions";
import type { Action, ActionContext, Outcome, UserAction } from "@powerloom/core";
import { ContextActionHost } from "./ContextActionHost";
import { inputSchemaOf } from "./inputSchemaOf";
import type { ActionProcessFactory } from "./models/ActionProcessFactory";
import { runsInAgentRuns } from "./runsInAgentRuns";

// A loaded user action on the one Action contract: each call is a process of its own, hosted by that call's context.
export function userActionOf(vault: string, { manifest, inputSchema, script }: LoadedAction, processOf: ActionProcessFactory): Outcome<UserAction> {
  const input = inputSchemaOf(inputSchema);

  if (!input.ok) {
    return input;
  }

  const { name, version, description, effect, needsPersonYes } = manifest;
  const action: UserAction = {
    name,
    version,
    description,
    input: input.value,
    ...(effect === "write" ? {} : { effect }),
    needsPersonYes,
    declares: script.declares,
    run: async (context, callInput) => {
      const refusal = callRefusal(vault, action, context);

      // Refused before a process starts, so it gets neither the session's secrets nor a built-in.
      if (refusal !== null) {
        return { ok: false, error: refusal };
      }

      const call = { input: callInput, context: { actor: context.actor, vault, runId: context.runId ?? null } };
      const { outcome } = await processOf(new ContextActionHost(context)).run(script, call);

      return outcome;
    },
  };

  return { ok: true, value: action };
}

function callRefusal(vault: string, action: Action<unknown, unknown>, { actor, sessionVault }: ActionContext): string | null {
  if (sessionVault && sessionVault !== vault) {
    return `"${action.name}" is an action of vault ${vault}: a session of vault ${sessionVault} can't run it.`;
  }

  if (actor === "agent" && !runsInAgentRuns(action)) {
    return `"${action.name}" can't run in an agent run: runs may only call reads that need no person's yes, until A6.`;
  }

  return null;
}
