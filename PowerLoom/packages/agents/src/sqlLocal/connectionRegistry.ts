import type { SqlInstanceConnection } from "@powerloom/sandbox";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";

const API_TIMEOUT_MS = 30_000;
const MAX_PROBLEM_CHARS = 300;

export type RegistryAnswer = { ok: true } | { ok: false; message: string };

// Registers the container as the vault's Local SQL connection through PowerLoom's API. The sign-in goes only into this
// request's body: every text that leaves here has it cut out, so it reaches neither the agent nor the log.
export function registerConnection(env: SqlLocalEnvironment, connection: SqlInstanceConnection): Promise<RegistryAnswer> {
  const body = JSON.stringify({ name: connection.name, connectionString: connectionStringOf(connection) });

  return callApi(env, "POST", connectionsPath(env), body, connection.password);
}

// Removes the vault's Local SQL connection of that name; the backend answers ok for a name it does not know.
export function unregisterConnection(env: SqlLocalEnvironment, name: string): Promise<RegistryAnswer> {
  return callApi(env, "DELETE", `${connectionsPath(env)}/${encodeURIComponent(name)}`);
}

export function connectionStringOf(connection: SqlInstanceConnection): string {
  return `Server=${connection.host},${connection.port};User ID=${connection.user};Password=${connection.password};TrustServerCertificate=True`;
}

function connectionsPath(env: SqlLocalEnvironment): string {
  return `/api/vaults/${encodeURIComponent(env.context.vault)}/local-sql/connections`;
}

async function callApi(env: SqlLocalEnvironment, method: string, path: string, body?: string, secret = ""): Promise<RegistryAnswer> {
  const baseUrl = env.deps.powerloomUrl;
  const headers = body === undefined ? undefined : { "Content-Type": "application/json" };

  try {
    const response = await env.options.fetcher(`${baseUrl}${path}`, { method, headers, body, signal: AbortSignal.timeout(API_TIMEOUT_MS) });

    return response.ok ? { ok: true } : { ok: false, message: without(secret, await problemText(response)) };
  } catch (error) {
    return { ok: false, message: without(secret, `PowerLoom's API at ${baseUrl} doesn't answer (${(error as Error).message}).`) };
  }
}

async function problemText(response: Response): Promise<string> {
  const text = await response.text();

  try {
    const problem = JSON.parse(text) as { detail?: string; title?: string };

    return problem.detail ?? problem.title ?? `${response.status} ${response.statusText}`;
  } catch {
    return `${response.status} ${response.statusText}: ${text.slice(0, MAX_PROBLEM_CHARS)}`;
  }
}

function without(secret: string, text: string): string {
  return secret ? text.split(secret).join("***") : text;
}
