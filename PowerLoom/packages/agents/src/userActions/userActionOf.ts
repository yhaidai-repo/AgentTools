import type { LoadedAction } from "@powerloom/actions";
import type { ActionContext, Outcome, UserAction } from "@powerloom/core";
import { ContextActionHost } from "./ContextActionHost";
import { inputSchemaOf } from "./inputSchemaOf";
import type { ActionProcessFactory } from "./models/ActionProcessFactory";

// A loaded user action on the one Action contract: each call is a process of its own, hosted by that call's context.
export function userActionOf(vault: string, { manifest, inputSchema, script, buildKey }: LoadedAction, processOf: ActionProcessFactory): Outcome<UserAction> {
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
    takesPersonsYes: true,
    declares: script.declares,
    buildKey,
    run: async (context, callInput) => {
      const refusal = callRefusal(vault, name, context);

      // Refused before a process starts, so it gets neither the session's secrets nor a built-in.
      if (refusal !== null) {
        return { ok: false, error: refusal };
      }

      const runId = context.run ? String(context.run.runId) : null;
      const call = { input: callInput, context: { actor: context.actor, vault, runId } };
      const { outcome } = await processOf(new ContextActionHost(context)).run(script, call, { onStarted: () => onStarted(context) });

      return outcome;
    },
  };

  return { ok: true, value: action };
}

// The script's process runs and has not got the call: the person's yes is taken now, and a call that goes on has started.
async function onStarted({ takePersonsYes, onScriptStarted }: ActionContext): Promise<Outcome<void>> {
  const taken: Outcome<void> = (await takePersonsYes?.()) ?? { ok: true, value: undefined };

  if (taken.ok) {
    onScriptStarted?.();
  }

  return taken;
}

function callRefusal(vault: string, name: string, { sessionVault }: ActionContext): string | null {
  return sessionVault && sessionVault !== vault ? `"${name}" is an action of vault ${vault}: a session of vault ${sessionVault} can't run it.` : null;
}
