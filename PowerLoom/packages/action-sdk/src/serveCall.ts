import { z } from "zod";
import type { ActionDefinition } from "./models/ActionDefinition.ts";
import type { ActionScriptContext } from "./models/ActionScriptContext.ts";
import type { CallMessage } from "./models/CallMessage.ts";
import type { Outcome } from "./models/Outcome.ts";
import type { ScriptChannel } from "./ScriptChannel.ts";

export async function serveCall<I>(definition: ActionDefinition<I>, channel: ScriptChannel): Promise<void> {
  const call = await channel.receiveCall();
  const outcome = await outcomeOf(definition, contextOf(call, channel), call.input);

  channel.sendResult(outcome);
}

function contextOf(call: CallMessage, channel: ScriptChannel): ActionScriptContext {
  return {
    ...call.context,
    call: (action, input) => channel.invoke(action, input),
    secret: (name) => secretOf(call.secrets, name),
  };
}

function secretOf(secrets: Record<string, string>, name: string): string {
  if (!Object.hasOwn(secrets, name)) {
    throw new Error(`The action's manifest doesn't list the secret "${name}".`);
  }

  return secrets[name];
}

async function outcomeOf<I>(definition: ActionDefinition<I>, context: ActionScriptContext, input: unknown): Promise<Outcome<unknown>> {
  try {
    const parsed = await definition.input.safeParseAsync(input);

    if (!parsed.success) {
      return { ok: false, error: z.prettifyError(parsed.error) };
    }

    return await definition.run(context, parsed.data);
  } catch (error) {
    console.error(error);

    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
