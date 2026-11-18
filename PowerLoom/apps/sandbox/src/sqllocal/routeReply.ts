import type { ServerResponse } from "node:http";
import { sendJson } from "../http/httpIo";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";

export interface Reply {
  /** The status of a success: 200, 201 or 204. */
  success: 200 | 201 | 204;
  outcome: SqlLocalOutcome<unknown>;
}

export function reply(success: Reply["success"], outcome: SqlLocalOutcome<unknown>): Reply {
  return { success, outcome };
}

export function send(response: ServerResponse, answer: Reply): void {
  if (!answer.outcome.ok) {
    sendError(response, answer.outcome.status, answer.outcome.reason);

    return;
  }

  if (answer.success === 204) {
    response.writeHead(204);
    response.end();

    return;
  }

  sendJson(response, answer.success, answer.outcome.value);
}

export function sendError(response: ServerResponse, status: number, message: string): void {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ error: message }));
}
