import type { Command } from "../models/Command";
import type { RefReadResult } from "../models/RefReadResult";
import { readRefCommand } from "./readRefCommand";

// The old name of ref.read (pbi_read over MCP, read_pbi for agents), kept because prompts, frameworks and skills edited
// in the UI and stored in the database still name it (plan AB). It answers exactly as ref.read.
export const readPbiCommand: Command<{ ref: string }, RefReadResult> = {
  ...readRefCommand,
  name: "pbi.read",
  description: `Deprecated alias of read_ref (ref_read over MCP); use that name. ${readRefCommand.description}`,
};
