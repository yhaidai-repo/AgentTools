import { subscribe, unsubscribe } from "node:diagnostics_channel";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { RequestListener } from "./models/RequestListener";
import type { RequestStart } from "./models/RequestStart";

// Node publishes every request of every node:http server here (next start included), so no handler needs a change.
const REQUEST_START = "http.server.request.start";

// Times each request from its arrival until its response closes (finished or cut off). A GET that asks for an event
// stream (MCP's notification stream) stays open as long as the chat does: it is neither a call in progress nor a request
// whose time means anything, so it is left out. It is told by the request: a response's headers written with writeHead
// can't be read back.
export class HttpRequestWatch {
  private readonly open = new Set<ServerResponse>();
  private readonly onStart = (message: unknown): void => this.started(message as RequestStart);

  constructor(private readonly listener: RequestListener) {}

  start(): void {
    subscribe(REQUEST_START, this.onStart);
  }

  stop(): void {
    unsubscribe(REQUEST_START, this.onStart);
  }

  openCalls(): number {
    return this.open.size;
  }

  private started({ request, response }: RequestStart): void {
    if (asksForEventStream(request)) {
      return;
    }

    const startedAt = performance.now();

    this.open.add(response);
    this.listener.started(this.open.size);
    response.once("close", () => this.closed(response, performance.now() - startedAt));
  }

  private closed(response: ServerResponse, milliseconds: number): void {
    this.open.delete(response);
    this.listener.finished(milliseconds);
  }
}

function asksForEventStream(request: IncomingMessage): boolean {
  return request.method === "GET" && String(request.headers.accept ?? "").includes("text/event-stream");
}
