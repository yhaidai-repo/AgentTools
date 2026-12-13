import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { RequestId } from "@modelcontextprotocol/sdk/types.js";
import type { ToolDefinition, ToolImage, ToolResult } from "@agenttools/runtime";
import { pageLinksBlock, pageLinksOf } from "@powerloom/core";
import type { PageLinkContext } from "./models/PageLinkContext";
import { toolCallRequest } from "./toolCallRequest";

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };

// Our tool definitions on an MCP server: the same conversion the Claude adapter makes for a run's in-process server,
// plus the annotations a client gates on (decision MCPQ-004, 2026-10-23).
export function registerTools(server: McpServer, tools: ToolDefinition<any>[], links?: PageLinkContext): void {
  for (const tool of tools) {
    registerTool(server, tool, links);
  }
}

function registerTool(server: McpServer, tool: ToolDefinition<any>, links: PageLinkContext | undefined): void {
  const annotations = { readOnlyHint: tool.annotations?.readOnly ?? false, destructiveHint: tool.annotations?.destructive ?? false };

  server.registerTool(tool.name, { description: tool.description, inputSchema: tool.input, annotations }, async (input: unknown, { requestId }: { requestId: RequestId }) => {
    try {
      const result = await toolCallRequest.run(requestId, () => tool.handler(input as never));

      const isError = result.isError ?? false;

      return { content: [text(isError ? failureText(tool.name, result.text) : result.text), ...pageLinkBlocks(result, input, links), ...imageBlocks(result.images)], isError };
    } catch (error) {
      // A failing tool is reported to the chat, not thrown: the session goes on and the log shows it.
      return { content: [text(`Error: ${failureText(tool.name, error instanceof Error ? error.message : String(error))}`)], isError: true };
    }
  });
}

function failureText(tool: string, message: string): string {
  return message.trim().length > 0 ? message : `${tool} failed without a message.`;
}

function text(value: string): Content {
  return { type: "text", text: value };
}

function pageLinkBlocks(result: ToolResult, input: unknown, links: PageLinkContext | undefined): Content[] {
  if (!links || result.isError) {
    return [];
  }

  const pages = pageLinksOf(result.text, vaultOf(input) ?? links.vault, links.bases);

  return pages.length > 0 ? [text(pageLinksBlock(pages))] : [];
}

function vaultOf(input: unknown): string | null {
  const vault = (input as { vault?: unknown } | null)?.vault;

  return typeof vault === "string" && vault.length > 0 ? vault : null;
}

function imageBlocks(images: ToolImage[] | undefined): Content[] {
  return (images ?? []).map((image) => ({ type: "image", data: image.data, mimeType: image.mimeType }));
}
