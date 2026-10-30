import { request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";

const SESSION_HEADER = "mcp-session-id";
const FORWARDED_REQUEST_HEADERS = ["accept", "content-type", SESSION_HEADER, "mcp-protocol-version", "last-event-id"];
const FORWARDED_RESPONSE_HEADERS = ["content-type", SESSION_HEADER, "mcp-protocol-version"];

// Forwards the agent's MCP traffic (`/cases/{owner}/mcp`, behind the service's token) to the case's Playwright MCP on
// loopback, streaming the answer back as it arrives (SSE). The MCP accepts only localhost as its host, so the service
// is the way in. The session id the MCP hands out is kept for the service's own calls.
export function forwardToMcp(request: IncomingMessage, response: ServerResponse, port: number, query: string, onSession: (id: string) => void): Promise<void> {
  const upstream = httpRequest({ host: "127.0.0.1", port, method: request.method, path: `/mcp${query}`, headers: pick(request.headers, FORWARDED_REQUEST_HEADERS) }, (answer) => {
    const session = answer.headers[SESSION_HEADER];

    if (typeof session === "string") {
      onSession(session);
    }

    response.writeHead(answer.statusCode ?? 502, pick(answer.headers, FORWARDED_RESPONSE_HEADERS));
    answer.pipe(response);
  });

  request.pipe(upstream);

  return new Promise((resolve, reject) => {
    upstream.on("error", reject);
    response.on("close", () => {
      upstream.destroy();
      resolve();
    });
  });
}

function pick(headers: IncomingMessage["headers"], names: string[]): Record<string, string | string[]> {
  return Object.fromEntries(names.filter((name) => headers[name] !== undefined).map((name) => [name, headers[name]!]));
}
