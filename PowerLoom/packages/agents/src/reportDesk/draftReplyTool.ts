import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { z } from "zod";
import type { ReportDeskDraft } from "./models/ReportDeskDraft";

const MAX_REPLY_CHARS = 1500;

// draft_reply: the mail to the reporter. Only noted here; nothing is sent until the author approves it.
export function createDraftReplyTool(draft: ReportDeskDraft): ToolDefinition<any> {
  return defineTool({
    name: "draft_reply",
    description: "Draft the reply to the reporter. The author reviews and may edit it, and it is sent only if they approve; each call replaces the earlier one.",
    input: {
      text: z.string().trim().min(1).max(MAX_REPLY_CHARS).describe("The mail's plain text: thanks and what will be recorded; no estimate or dates, no secrets, no links"),
    },
    handler: async ({ text }) => {
      draft.reply = text;

      return { text: "Reply drafted; it is put on the report when your run succeeds." };
    },
    annotations: { readOnly: false },
    replayOnResume: true,
  });
}
