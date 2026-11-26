import assert from "node:assert/strict";
import { on, EventEmitter } from "node:events";
import { setImmediate as nextTurn } from "node:timers/promises";
import type { Outcome } from "../models/Outcome.ts";
import { ScriptChannel } from "../ScriptChannel.ts";
import type { ScriptedHost } from "./models/ScriptedHost.ts";

// The host's end of a script's channel: sends the call, then whatever the test answers.
export function scriptedHost(input: unknown, secrets: Record<string, string> = {}): ScriptedHost {
  const stdin = new EventEmitter();
  const lines = on(stdin, "line", { close: ["end"] });
  const sent: Record<string, unknown>[] = [];
  const say = (message: object) => stdin.emit("line", JSON.stringify(message));
  const resultSent = () => sent.find((message) => message.type === "result")?.outcome as Outcome<unknown>;

  say({ type: "call", nonce: "nonce-1", input, context: { actor: "agent:tester", vault: "example", runId: null }, secrets });

  return {
    sent,
    channel: new ScriptChannel(textOf(lines), (line) => sent.push(JSON.parse(line))),
    answer: async (id, outcome) => {
      await nextTurn();
      say({ type: "invokeResult", id, outcome });
    },
    close: () => void nextTurn().then(() => stdin.emit("end")),
    resultSent,
    errorSent: () => {
      const outcome = resultSent();

      assert.equal(outcome.ok, false);

      return outcome.ok ? "" : outcome.error;
    },
  };
}

async function* textOf(events: AsyncIterable<string[]>): AsyncGenerator<string> {
  for await (const [line] of events) {
    yield line;
  }
}
