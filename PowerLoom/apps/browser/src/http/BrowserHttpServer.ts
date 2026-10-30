import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { BadRequest } from "./BadRequest";
import type { BrowserRoutes } from "./BrowserRoutes";
import { isAuthorized, sendJson, sendProblem } from "./httpIo";

// The service's HTTP side: /health without a token (the compose healthcheck), everything else with it. Requests are
// not timed out by the server: an MCP stream stays open as long as the agent reads it.
export class BrowserHttpServer {
  private readonly server: Server;

  constructor(
    private readonly routes: BrowserRoutes,
    private readonly token: string,
  ) {
    this.server = createServer({ requestTimeout: 0 }, (request, response) => void this.serve(request, response));
  }

  listen(port: number): void {
    this.server.listen(port);
  }

  address(): number {
    return (this.server.address() as { port: number }).port;
  }

  close(): Promise<void> {
    this.server.closeAllConnections();

    return new Promise((resolve) => this.server.close(() => resolve()));
  }

  private async serve(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      await this.answer(request, response);
    } catch (error) {
      answerError(response, error);
    }
  }

  private async answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (request.url === "/health") {
      return sendJson(response, 200, { ok: true });
    }

    if (!isAuthorized(request, this.token)) {
      return sendProblem(response, 401, "The browser token is missing or wrong");
    }

    return this.routes.handle(request, response);
  }
}

function answerError(response: ServerResponse, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);

  if (error instanceof BadRequest || error instanceof SyntaxError) {
    sendProblem(response, 400, message);

    return;
  }

  console.error("browser request failed:", error);

  if (!response.headersSent) {
    sendProblem(response, 502, message);
  }
}
