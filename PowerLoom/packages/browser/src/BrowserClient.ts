import type { BrowserAnswer } from "./models/BrowserAnswer";
import type { CaseStatus } from "./models/CaseStatus";
import type { ClosedCase } from "./models/ClosedCase";
import type { HttpAnswer } from "./models/HttpAnswer";
import type { HttpRequestInput } from "./models/HttpRequestInput";
import type { McpEndpoint } from "./models/McpEndpoint";
import type { McpToolAnswer } from "./models/McpToolAnswer";
import type { OpenCaseRequest } from "./models/OpenCaseRequest";
import type { TypeRequest } from "./models/TypeRequest";

// A close waits for the MCP to write the video and trace; an http_request may wait for a slow API.
const REQUEST_TIMEOUT_MS = 120_000;

// PowerLoom's browser service (compose service `browser`, docs/browser-service.md): one recorded headless browser
// case per run or chat session, reached with the service's token.
export class BrowserClient {
  constructor(
    private readonly url: string,
    private readonly token: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  openCase(request: OpenCaseRequest): Promise<BrowserAnswer<CaseStatus>> {
    return this.call("POST", "/cases", request);
  }

  caseStatus(owner: string): Promise<BrowserAnswer<CaseStatus>> {
    return this.call("GET", `/cases/${encodeURIComponent(owner)}`);
  }

  listCases(): Promise<BrowserAnswer<CaseStatus[]>> {
    return this.call("GET", "/cases");
  }

  // Without keepScreenshots the case's images are removed as it closes; the video and the trace stay.
  closeCase(owner: string, keepScreenshots = true): Promise<BrowserAnswer<ClosedCase>> {
    const query = keepScreenshots ? "" : "?screenshots=drop";

    return this.call("DELETE", `/cases/${encodeURIComponent(owner)}${query}`);
  }

  // The owner's case's Playwright MCP, behind the service's token (the MCP itself accepts only localhost).
  mcpEndpoint(owner: string): McpEndpoint {
    return { url: `${this.url}/cases/${encodeURIComponent(owner)}/mcp`, headers: { Authorization: `Bearer ${this.token}` } };
  }

  typeText(owner: string, request: TypeRequest): Promise<BrowserAnswer<McpToolAnswer>> {
    return this.call("POST", `/cases/${encodeURIComponent(owner)}/type`, request);
  }

  browserImage(owner: string, caseName: string, file: string): Promise<BrowserAnswer<{ base64: string }>> {
    return this.call("GET", `/image?owner=${encodeURIComponent(owner)}&caseName=${encodeURIComponent(caseName)}&file=${encodeURIComponent(file)}`);
  }

  httpRequest(input: HttpRequestInput): Promise<BrowserAnswer<HttpAnswer>> {
    return this.call("POST", "/http-request", input);
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<BrowserAnswer<T>> {
    const response = await this.send(method, path, body);

    if (response instanceof Error) {
      return { ok: false, message: `PowerLoom's browser service at ${this.url} doesn't answer (${response.message}). It runs as the compose service "browser" (profile browser).`, denied: false };
    }

    return answerOf<T>(response);
  }

  private async send(method: string, path: string, body: unknown): Promise<Response | Error> {
    const headers: Record<string, string> = { Authorization: `Bearer ${this.token}` };

    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    try {
      return await this.fetcher(`${this.url}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (error) {
      return error as Error;
    }
  }
}

async function answerOf<T>(response: Response): Promise<BrowserAnswer<T>> {
  if (response.status === 401) {
    return { ok: false, message: "The browser service refused the token: BROWSER_TOKEN must be the same for the service and its callers (.env).", denied: true };
  }

  const text = await response.text();

  if (!response.ok) {
    return { ok: false, message: problemText(text, response), denied: false };
  }

  return { ok: true, value: (text ? JSON.parse(text) : null) as T };
}

// The service answers errors as problem details; their `detail` is the sentence for the agent.
function problemText(text: string, response: Response): string {
  try {
    const problem = JSON.parse(text) as { detail?: string; title?: string };

    return problem.detail ?? problem.title ?? `${response.status} ${response.statusText}`;
  } catch {
    return `${response.status} ${response.statusText}: ${text.slice(0, 300)}`;
  }
}
