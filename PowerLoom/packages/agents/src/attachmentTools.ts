import { readAttachmentAction } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { ToolDefinition } from "@agenttools/runtime";
import { actionToolName, agentActionContext, createActionTool } from "./actionTool";
import type { AttachmentOwnerInputs } from "./models/AttachmentOwnerInputs";

// A run's read_attachment reads one owner's uploads, which the agent can't choose: its PBI's.
export function createAttachmentTool(db: PowerLoomDb, adoId: number): ToolDefinition<any> {
  return ownedAttachmentTool(db, { pbiId: adoId, taskId: undefined });
}

// A task without a PBI reads its own files only (user decision 2026-11-06).
export function createTaskAttachmentTool(db: PowerLoomDb, itemId: string): ToolDefinition<any> {
  return ownedAttachmentTool(db, { pbiId: undefined, taskId: itemId });
}

// Both owner inputs are set, so both leave the tool's input.
function ownedAttachmentTool(db: PowerLoomDb, owner: AttachmentOwnerInputs): ToolDefinition<any> {
  return createActionTool(actionToolName(readAttachmentAction.name), readAttachmentAction, agentActionContext(db, ""), owner);
}
