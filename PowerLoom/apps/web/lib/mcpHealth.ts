import type { McpState } from "@/models/McpState";

const DEFAULT_URL = "http://mcp:3110";
const TIMEOUT_MS = 3_000;

// The MCP server's state: not installed when MCP_URL is set but empty (the installer's mark for an app that wasn't chosen,
// scripts/Deployment.Apps.ps1), else whether its health check answers, asked over the compose network with a short timeout.
export async function mcpState(): Promise<McpState> {
  if (process.env.MCP_URL === "") {
    return "not installed";
  }

  return await mcpAnswers() ? "answers" : "no answer";
}

async function mcpAnswers(): Promise<boolean> {
  try {
    const response = await fetch(`${(process.env.MCP_INTERNAL_URL ?? DEFAULT_URL).replace(/\/+$/, "")}/health`, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });

    return response.ok;
  } catch {
    return false;
  }
}
