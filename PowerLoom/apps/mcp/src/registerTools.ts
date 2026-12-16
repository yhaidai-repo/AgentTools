import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { RequestId } from "@modelcontextprotocol/sdk/types.js";
import type { ToolDefinition, ToolImage, ToolResult } from "@agenttools/runtime";
import { pageLinksBlock, pageLinksOf, pageRefLabel, pageRefsOf, type PageRef } from "@powerloom/core";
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

      const pages = await pageLinkBlocks(result, input, links);

      return { content: [text(isError ? failureText(tool.name, result.text) : result.text), ...pages, ...imageBlocks(result.images)], isError };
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

async function pageLinkBlocks(result: ToolResult, input: unknown, links: PageLinkContext | undefined): Promise<Content[]> {
  if (!links || result.isError) {
    return [];
  }

  const refs = pageRefsOf(result.text);
  const owners = await ownersOf(refs, links);
  const callVault = vaultOf(input) ?? links.vault;
  const pages = pageLinksOf(refs, (ref) => owners.get(pageRefLabel(ref)) ?? callVault, links.bases);

  return pages.length > 0 ? [text(pageLinksBlock(pages))] : [];
}

// The call has done its work by now, so a failed lookup must not report it as failed: the links then name the call's vault.
async function ownersOf(refs: PageRef[], links: PageLinkContext): Promise<ReadonlyMap<string, string>> {
  try {
    return await links.vaultsOf(refs);
  } catch (error) {
    console.error("looking up the vaults of page links failed:", error);

    return new Map();
  }
}

function vaultOf(input: unknown): string | null {
  const vault = (input as { vault?: unknown } | null)?.vault;

  return typeof vault === "string" && vault.length > 0 ? vault : null;
}

function imageBlocks(images: ToolImage[] | undefined): Content[] {
  return (images ?? []).map((image) => ({ type: "image", data: image.data, mimeType: image.mimeType }));
}
