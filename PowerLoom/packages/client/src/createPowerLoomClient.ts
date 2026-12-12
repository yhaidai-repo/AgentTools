import createClient from "openapi-fetch";
import type { paths } from "./schema";
import { REQUEST_TIMEOUT_MS, withServiceToken } from "./serviceToken";

export type PowerLoomClient = ReturnType<typeof createClient<paths>>;

const REQUEST_METHODS = new Set<string | symbol>(["GET", "PUT", "POST", "DELETE", "OPTIONS", "HEAD", "PATCH", "TRACE"]);

// PowerLoom's API (the .NET backend), typed from PowerLoom/openapi/PowerLoom.Api.json (`npm run openapi -w
// @powerloom/client` after an API change). The web and the MCP server share this one client. Every request carries the service token
// (POWERLOOM_SERVICE_TOKEN, or `token`), so no call site handles it, and a call that passes no `signal` stops after `timeoutMs` (30 s);
// a call that passes one (LONG_REQUEST_TIMEOUT_MS for a long job) keeps it.
export function createPowerLoomClient(baseUrl: string | undefined, fetcher?: typeof fetch, token?: string, timeoutMs: number = REQUEST_TIMEOUT_MS): PowerLoomClient {
  const client = createClient<paths>({ baseUrl: baseUrl?.replace(/\/+$/, "") ?? "http://powerloom-url-not-set", fetch: withServiceToken(fetcher, token, timeoutMs) });

  return withDefaultTimeout(client, timeoutMs);
}

function withDefaultTimeout(client: PowerLoomClient, timeoutMs: number): PowerLoomClient {
  return new Proxy(client, {
    get(target, property, receiver) {
      const member = Reflect.get(target, property, receiver);

      if (!REQUEST_METHODS.has(property) || typeof member !== "function") {
        return member;
      }

      return (path: string, init?: { signal?: AbortSignal }) => member(path, { ...init, signal: init?.signal ?? AbortSignal.timeout(timeoutMs) });
    },
  });
}
