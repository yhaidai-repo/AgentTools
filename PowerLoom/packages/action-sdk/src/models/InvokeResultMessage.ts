import type { Outcome } from "./Outcome.ts";

export interface InvokeResultMessage {
  type: "invokeResult";
  id: number;
  outcome: Outcome<unknown>;
}
