import type { Action } from "../models/Action";
import type { RefReadResult } from "../models/RefReadResult";
import { readRefAction } from "./readRefAction";

// The old name of ref.read (pbi_read over MCP, read_pbi for agents), kept because prompts, frameworks and skills edited
// in the UI and stored in the database still name it (plan AB). It answers exactly as ref.read.
export const readPbiAction: Action<{ ref: string }, RefReadResult> = {
  ...readRefAction,
  name: "pbi.read",
  description: `Deprecated alias of read_ref (ref_read over MCP); use that name. ${readRefAction.description}`,
};
