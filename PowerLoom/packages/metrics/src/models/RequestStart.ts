import type { IncomingMessage, ServerResponse } from "node:http";

/** What Node publishes on `http.server.request.start`. */
export interface RequestStart {
  request: IncomingMessage;
  response: ServerResponse;
}
