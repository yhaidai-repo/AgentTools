// What the script and its host share: one JSON message per line, the call and the answers on stdin, the script's own on stdout.
export { linesOf } from "./protocol/linesOf.ts";
export type { ActionCallContext } from "./models/ActionCallContext.ts";
export type { CallMessage } from "./models/CallMessage.ts";
export type { InvokeMessage } from "./models/InvokeMessage.ts";
export type { InvokeResultMessage } from "./models/InvokeResultMessage.ts";
export type { Outcome } from "./models/Outcome.ts";
export type { ResultMessage } from "./models/ResultMessage.ts";
