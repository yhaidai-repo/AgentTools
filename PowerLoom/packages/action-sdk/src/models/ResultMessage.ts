import type { Outcome } from "./Outcome.ts";

export interface ResultMessage {
  type: "result";
  nonce: string;
  outcome: Outcome<unknown>;
}
