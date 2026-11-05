import { attachmentsBlock, loadTaskAttachments } from "@powerloom/core";
import { createTaskAttachmentTool } from "../attachmentTools";
import type { AgentDeps } from "../models/AgentDeps";
import type { AgentRunInfo } from "../models/AgentRunInfo";
import type { AgentRunInput } from "../models/AgentRunInput";

// The files the user attached to a task without a PBI (user decision 2026-11-06): listed in the first message, read with
// read_attachment. A PBI task's files are on its PBI too, so the PBI's context already lists them.
export async function withTaskFiles(deps: AgentDeps, info: AgentRunInfo, input: AgentRunInput): Promise<AgentRunInput> {
  if (info.pbiId !== null || !info.itemId) {
    return input;
  }

  const attachments = await loadTaskAttachments(deps.db, info.itemId);

  if (attachments.length === 0) {
    return input;
  }

  const tools = hasReadAttachment(input) ? input.tools : [...input.tools, createTaskAttachmentTool(deps.db, info.itemId)];

  return { ...input, firstMessage: `${input.firstMessage}\n\n${attachmentsBlock(attachments)}`, tools };
}

// A continued run opens with its continuation note, not its first message: the files attached since the earlier run
// started are told there. A PBI task reads them through the PBI's read_attachment, a task without one through its own.
export async function filesSinceBlock(deps: AgentDeps, itemId: string | undefined, since: Date): Promise<string> {
  const attachments = itemId ? await loadTaskAttachments(deps.db, itemId, since) : [];

  if (attachments.length === 0) {
    return "";
  }

  const lines = attachments.map((entry) => `- ${entry.id} ${entry.fileName}`);

  return ["<new-attachments>", "The user attached these files to the task after your previous run started. Read them with read_attachment.", ...lines, "</new-attachments>"].join("\n");
}

function hasReadAttachment(input: AgentRunInput): boolean {
  return input.tools.some((tool) => tool.name === "read_attachment");
}
