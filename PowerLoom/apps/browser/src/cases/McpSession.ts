import type { McpToolAnswer } from "../models/McpToolAnswer";

const SESSION_HEADER = "mcp-session-id";
const CALL_TIMEOUT_MS = 60_000;

type JsonRpcMessage = { result?: { content?: { type: string; text?: string }[]; isError?: boolean }; error?: { message?: string } };

// The service's own calls into the case's MCP session (the one the agent opened through the proxy): typing a value,
// stopping the recordings, closing the browser. Streamable HTTP: one POST per JSON-RPC call; the answer comes as JSON
// or as an SSE stream whose last message carries the result.
export class McpSession {
  sessionId: string | null = null;
  private nextId = 1_000_000;

  constructor(private readonly port: number) {}

  async callTool(name: string, args: Record<string, unknown>, timeoutMs = CALL_TIMEOUT_MS): Promise<McpToolAnswer> {
    if (!this.sessionId) {
      return { text: "No MCP session: the agent has to open the browser case through the proxy first.", isError: true };
    }

    const response = await fetch(`http://127.0.0.1:${this.port}/mcp`, {
      method: "POST",
      headers: { Accept: "application/json, text/event-stream", "Content-Type": "application/json", [SESSION_HEADER]: this.sessionId },
      body: JSON.stringify({ jsonrpc: "2.0", id: this.nextId++, method: "tools/call", params: { name, arguments: args } }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await response.text();

    if (!response.ok) {
      return { text: `The MCP answered ${response.status}: ${body.slice(0, 300)}`, isError: true };
    }

    return answerOf(resultMessage(body, response.headers.get("content-type")));
  }
}

// SSE: the result is the last `data:` line that holds a JSON-RPC result or error; plain JSON: the body itself.
export function resultMessage(body: string, contentType: string | null): JsonRpcMessage | null {
  if (!contentType?.startsWith("text/event-stream")) {
    return tryParse(body);
  }

  const messages = body.split("\n").filter((line) => line.startsWith("data:")).map((line) => tryParse(line.slice("data:".length).trim()));

  return messages.filter((message) => message?.result !== undefined || message?.error !== undefined).at(-1) ?? null;
}

export function answerOf(message: JsonRpcMessage | null): McpToolAnswer {
  if (!message) {
    return { text: "The MCP gave no result.", isError: true };
  }

  if (message.error) {
    return { text: message.error.message ?? JSON.stringify(message.error), isError: true };
  }

  const texts = (message.result?.content ?? []).filter((part) => part.type === "text").map((part) => part.text ?? "");

  return { text: texts.join("\n"), isError: message.result?.isError === true };
}

function tryParse(json: string): JsonRpcMessage | null {
  try {
    return JSON.parse(json) as JsonRpcMessage;
  } catch {
    return null;
  }
}
