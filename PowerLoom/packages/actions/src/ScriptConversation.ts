import { randomUUID } from "node:crypto";
import type { CallMessage, Outcome } from "@powerloom/action-sdk/protocol";
import type { DeclaredCalls } from "./DeclaredCalls";
import { MAX_STDOUT_BYTES } from "./limits";
import type { ActionCall } from "./models/ActionCall";
import { scriptLine } from "./scriptLine";
import type { ScriptLog } from "./ScriptLog";
import type { ScriptProcess } from "./ScriptProcess";

export class ScriptConversation {
  private readonly nonce = randomUUID();

  constructor(
    private readonly script: ScriptProcess,
    private readonly calls: DeclaredCalls,
    private readonly log: ScriptLog,
  ) {}

  async hold(call: ActionCall, secrets: Record<string, string>): Promise<Outcome<unknown>> {
    const opening: CallMessage = { type: "call", nonce: this.nonce, input: call.input, context: call.context, secrets };

    this.script.send(opening);

    const ending = await this.listen(this.script.lines());

    await this.calls.settled();

    return ending;
  }

  private async listen(lines: AsyncGenerator<string>): Promise<Outcome<unknown>> {
    let ending: Outcome<unknown> | null = null;

    while (ending === null) {
      const next = await lines.next();

      ending = next.done ? this.endedWithoutResult() : this.endingFrom(next.value);
    }

    return ending;
  }

  private endingFrom(line: string): Outcome<unknown> | null {
    const received = scriptLine(line, this.nonce);

    switch (received.kind) {
      case "printed":
        this.log.add(line);

        return null;

      case "invoke":
        this.calls.start(received.message, (answer) => this.script.send(answer));

        return null;

      case "result":
        return received.message.outcome;

      case "invalid":
        return { ok: false, error: "The action sent a message PowerLoom can't read; its run function must return an outcome." };
    }
  }

  private endedWithoutResult(): Outcome<unknown> {
    if (this.script.outputTooLarge) {
      return { ok: false, error: `The action wrote more than ${MAX_STDOUT_BYTES} bytes of output.` };
    }

    return { ok: false, error: "The action ended without a result." };
  }
}
