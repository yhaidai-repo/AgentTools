import { noTextAnswer, parseAttachmentRef } from "@powerloom/core";
import { attachment, type PowerLoomDb } from "@powerloom/db";
import { defineTool, type ToolDefinition, type ToolResult } from "@agenttools/runtime";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { AttachmentOwner } from "./models/AttachmentOwner";
import { PAGE_CHARS, textPage } from "./textPages";

const attachmentInput = {
  id: z.string().describe("Attachment id, e.g. ATT-3"),
  offset: z.number().int().min(0).default(0).describe("Character offset; use the one the previous page gave"),
};

// read_attachment: the text of the PBI's uploads (converted on upload), in pages so a long document can't flood the context.
export function createAttachmentTool(db: PowerLoomDb, adoId: number): ToolDefinition<any> {
  return defineTool({
    name: "read_attachment",
    annotations: { readOnly: true },
    description: `Read a file the user uploaded for this PBI (listed in <attachments>), as text, ${PAGE_CHARS} characters per call.`,
    input: attachmentInput,
    handler: (input) => readAttachment(db, pbiOwner(adoId), input.id, input.offset),
  });
}

// A task without a PBI reads its own files only (user decision 2026-11-06).
export function createTaskAttachmentTool(db: PowerLoomDb, itemId: string): ToolDefinition<any> {
  return defineTool({
    name: "read_attachment",
    annotations: { readOnly: true },
    description: `Read a file the user attached to this task (listed in <attachments>), as text, ${PAGE_CHARS} characters per call.`,
    input: attachmentInput,
    handler: (input) => readAttachment(db, { condition: eq(attachment.itemId, itemId), name: itemId }, input.id, input.offset),
  });
}

// The chat's variant: no task names the PBI, so the call does (stage 2 of the powerloom-mcp design, 2026-10-23).
export function createChatAttachmentTool(db: PowerLoomDb): ToolDefinition<any> {
  return defineTool({
    name: "read_attachment",
    description: `Read a file the user uploaded for a PBI (ref_read lists them as ATT-<n>), as text, ${PAGE_CHARS} characters per call.`,
    input: { pbiId: z.number().int().positive().describe("The PBI's id, e.g. 38519"), ...attachmentInput },
    annotations: { readOnly: true },
    handler: (input) => readAttachment(db, pbiOwner(input.pbiId), input.id, input.offset),
  });
}

function pbiOwner(adoId: number): AttachmentOwner {
  return { condition: eq(attachment.pbiId, adoId), name: `PBI-${adoId}` };
}

async function readAttachment(db: PowerLoomDb, owner: AttachmentOwner, ref: string, offset: number): Promise<ToolResult> {
  const id = parseAttachmentRef(ref);
  const [row] = id === null ? [] : await db.select({ text: attachment.text, fileName: attachment.fileName, sizeBytes: attachment.sizeBytes }).from(attachment).where(and(eq(attachment.id, id), owner.condition));

  if (!row) {
    return { text: `No attachment ${ref} on ${owner.name}.`, isError: true };
  }

  if (row.text === null) {
    return { text: noTextAnswer(ref, row.fileName, row.sizeBytes) };
  }

  return { text: textPage(row.text, offset) };
}
