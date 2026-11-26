import type { InvokeMessage, ResultMessage } from "@powerloom/action-sdk/protocol";
import type { ScriptLine } from "./models/ScriptLine";

// A line counts as a message only with the call's nonce; every other line is something the script printed.
export function scriptLine(line: string, nonce: string): ScriptLine {
  const message = objectOf(line);

  if (message?.nonce !== nonce) {
    return { kind: "printed" };
  }

  if (isInvoke(message)) {
    return { kind: "invoke", message };
  }

  return isResult(message) ? { kind: "result", message } : { kind: "invalid" };
}

function objectOf(text: string): Record<string, unknown> | null {
  try {
    return asObject(JSON.parse(text));
  } catch {
    return null;
  }
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function isInvoke(message: object): message is InvokeMessage {
  const { type, id, action } = message as Partial<InvokeMessage>;

  return type === "invoke" && typeof id === "number" && typeof action === "string";
}

function isResult(message: object): message is ResultMessage {
  const { type, outcome } = message as Partial<ResultMessage>;

  return type === "result" && isOutcome(outcome);
}

function isOutcome(value: unknown): boolean {
  const outcome = asObject(value);

  return outcome?.ok === true || (outcome?.ok === false && typeof outcome.error === "string");
}
