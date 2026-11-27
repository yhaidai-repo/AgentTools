import type { LoadedAction } from "@powerloom/actions";
import type { Outcome, UserAction } from "@powerloom/core";
import { ContextActionHost } from "./ContextActionHost";
import { inputSchemaOf } from "./inputSchemaOf";
import type { ActionProcessFactory } from "./models/ActionProcessFactory";

// A loaded user action on the one Action contract: each call is a process of its own, hosted by that call's context.
export function userActionOf(vault: string, { manifest, inputSchema, script }: LoadedAction, processOf: ActionProcessFactory): Outcome<UserAction> {
  const input = inputSchemaOf(inputSchema);

  if (!input.ok) {
    return input;
  }

  const { name, version, description, effect, needsPersonYes } = manifest;

  return {
    ok: true,
    value: {
      name,
      version,
      description,
      input: input.value,
      ...(effect === "write" ? {} : { effect }),
      needsPersonYes,
      declares: script.declares,
      run: async (context, callInput) => {
        // Refused before a process starts, so it gets neither the session's secrets nor a built-in.
        if (context.sessionVault && context.sessionVault !== vault) {
          return { ok: false, error: `"${name}" is an action of vault ${vault}: a session of vault ${context.sessionVault} can't run it.` };
        }

        const call = { input: callInput, context: { actor: context.actor, vault, runId: context.runId ?? null } };
        const { outcome } = await processOf(new ContextActionHost(context)).run(script, call);

        return outcome;
      },
    },
  };
}
