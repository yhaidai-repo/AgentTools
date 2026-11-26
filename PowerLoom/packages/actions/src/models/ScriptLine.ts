import type { InvokeMessage, ResultMessage } from "@powerloom/action-sdk/protocol";

export type ScriptLine =
  | { kind: "printed" }
  | { kind: "invalid" }
  | { kind: "invoke"; message: InvokeMessage }
  | { kind: "result"; message: ResultMessage };
