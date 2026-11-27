import type { Redactor } from "../Redactor";
import type { ActionCall } from "./ActionCall";
import type { ActionRunOptions } from "./ActionRunOptions";
import type { ActionScript } from "./ActionScript";

export interface PreparedCall {
  script: ActionScript;
  call: ActionCall;
  secrets: Record<string, string>;
  redactor: Redactor;
  maxInvokes: number;
  onStarted?: ActionRunOptions["onStarted"];
}
