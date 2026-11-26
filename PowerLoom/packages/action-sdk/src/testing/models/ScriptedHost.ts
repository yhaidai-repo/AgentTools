import type { Outcome } from "../../models/Outcome.ts";
import type { ScriptChannel } from "../../ScriptChannel.ts";

export interface ScriptedHost {
  channel: ScriptChannel;
  sent: Record<string, unknown>[];
  answer(id: number, outcome: Outcome<unknown>): Promise<void>;
  close(): void;
  resultSent(): Outcome<unknown>;
  errorSent(): string;
}
