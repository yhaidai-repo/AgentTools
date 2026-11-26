import { describeAction } from "./describeAction.ts";
import type { ActionDefinition } from "./models/ActionDefinition.ts";
import type { DenoRuntime } from "./models/DenoRuntime.ts";
import { linesOf } from "./protocol/linesOf.ts";
import { ScriptChannel } from "./ScriptChannel.ts";
import { serveCall } from "./serveCall.ts";
import { writeLine } from "./writeLine.ts";

declare const Deno: DenoRuntime;

const DESCRIBE_FLAG = "--describe";

export async function defineAction<I>(definition: ActionDefinition<I>): Promise<void> {
  const print = (line: string) => writeLine(line, Deno.stdout);

  if (Deno.args.includes(DESCRIBE_FLAG)) {
    print(describeAction(definition));

    return;
  }

  await serveCall(definition, new ScriptChannel(linesOf(Deno.stdin.readable), print));
}
