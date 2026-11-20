import createClient from "openapi-fetch";
import type { paths } from "./schema";
import { withServiceToken } from "./serviceToken";

export type PowerLoomClient = ReturnType<typeof createClient<paths>>;

// PowerLoom's API (the .NET backend), typed from PowerLoom/openapi/PowerLoom.Api.json (`npm run openapi -w
// @powerloom/client` after an API change). The web and the MCP server share this one client. Every request carries the service token
// (POWERLOOM_SERVICE_TOKEN, or `token`), so no call site handles it.
export function createPowerLoomClient(baseUrl: string | undefined, fetcher?: typeof fetch, token?: string): PowerLoomClient {
  return createClient<paths>({ baseUrl: baseUrl?.replace(/\/+$/, "") ?? "http://powerloom-url-not-set", fetch: withServiceToken(fetcher, token) });
}
