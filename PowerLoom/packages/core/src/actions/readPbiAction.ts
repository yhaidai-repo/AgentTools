import type { Action } from "../models/Action";
import type { RefReadResult } from "../models/RefReadResult";
import { readRefAction } from "./readRefAction";

// The old name of ref.read (the tool pbi_read), kept because prompts, frameworks and skills edited in the UI and stored
// in the database may still name it (plan AB). It answers exactly as ref.read.
export const readPbiAction: Action<{ ref: string }, RefReadResult> = {
  ...readRefAction,
  name: "pbi.read",
  description: `Deprecated alias of ref_read; use that name. ${readRefAction.description}`,
};
