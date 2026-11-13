import type { AnswerValue } from "./AnswerValue";

export type CloseDecision = "answer" | "dismiss" | "done" | "cancel";

// A person closing a question or human task in the web UI. An item with an answer form takes `answers` ({fieldId: value})
// and its comment as `resolution`; any other item takes `resolution` as the answer.
export interface CloseItemRequest {
  itemId: string;
  adoId: number | null;
  decision: CloseDecision;
  resolution: string | null;
  hasAttachment: boolean;
  answers?: Record<string, AnswerValue>;
}
