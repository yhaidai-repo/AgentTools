import type { ActionCallContext, ActionHost, Outcome } from "@powerloom/actions";
import { findAction, runAction, type ActionContext, type ActionEffectName } from "@powerloom/core";
import { builtInEffectOf } from "./builtInEffectOf";
import { invokeRefusal, pinnedToVault } from "./invokeLimits";

const NO_SECRETS = "Secrets need DevHub: they stay in DevHub on the host. Switch on the vault's DevHub (Settings → DevHub) and start it on the host.";

// What a user action's script reaches PowerLoom through: the built-in actions, run as the caller but kept to the user
// action's vault, and the caller's secrets.
export class ContextActionHost implements ActionHost {
  private invoked = 0;

  constructor(private readonly context: ActionContext) {}

  effectOf(actionName: string): ActionEffectName | null {
    return builtInEffectOf(actionName);
  }

  async invoke(actionName: string, input: unknown, { vault }: ActionCallContext, signal: AbortSignal): Promise<Outcome<unknown>> {
    // Numbered before anything is awaited, in the order the script asks.
    const key = this.keyOfInvoke(this.invoked++);
    const action = findAction(actionName);

    if (!action) {
      return { ok: false, error: `There is no built-in action "${actionName}".` };
    }

    const refusal = invokeRefusal(action, input);

    if (refusal !== null) {
      return { ok: false, error: refusal };
    }

    if (signal.aborted) {
      return { ok: false, error: `"${actionName}" wasn't run: the user action's call is over.` };
    }

    // The built-ins keep to the action's vault, never to the other vaults a chat that called the action may use.
    return runAction(action, { ...this.context, ...key, sessionVault: vault, allowedVaults: undefined, signal }, pinnedToVault(action, input, vault));
  }

  async secretValue(name: string): Promise<Outcome<string>> {
    return this.context.secrets?.secretValue(name) ?? { ok: false, error: NO_SECRETS };
  }

  async redactionValues(): Promise<string[]> {
    return (await this.context.secrets?.redactionValues()) ?? [];
  }

  private keyOfInvoke(index: number): Pick<ActionContext, "idempotencyKey"> {
    const { idempotencyKey } = this.context;

    return idempotencyKey ? { idempotencyKey: `${idempotencyKey}:${index}` } : {};
  }
}
