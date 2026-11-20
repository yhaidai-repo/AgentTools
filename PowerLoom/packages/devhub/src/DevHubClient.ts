import type { DevHubAnswer } from "./models/DevHubAnswer";
import type { ImportedSource } from "./models/ImportedSource";
import type { SourceBundle } from "./models/SourceBundle";
import type { StackLog } from "./models/StackLog";
import type { StackServiceInfo } from "./models/StackServiceInfo";
import type { StackStatus } from "./models/StackStatus";
import type { StackStopped } from "./models/StackStopped";
import type { StartStackRequest } from "./models/StartStackRequest";

// A status call starts a PowerShell script on the host and a stop waits for docker compose; both take seconds.
const REQUEST_TIMEOUT_MS = 90_000;
// An import sends a bundle of a branch's commits and DevHub checks it out into its own clone.
const IMPORT_TIMEOUT_MS = 10 * 60_000;
const DEVHUB_SCRIPT = "D:/Projects/AgentTools/DevSecrets/Start-DevHub.ps1";

// DevHub on the Windows host (DevSecrets DevHub): it runs Start-/Get-/Stop-LocalStack.ps1 for agents, which can't run
// them from Docker, and hands out the dev secrets PowerLoom's browser types or fills in. Every call carries the vault's
// token.
export class DevHubClient {
  constructor(
    private readonly url: string,
    private readonly token: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  health(): Promise<DevHubAnswer<unknown>> {
    return this.call("GET", "/health");
  }

  services(): Promise<DevHubAnswer<StackServiceInfo[]>> {
    return this.call("GET", "/services");
  }

  // The values profiles a stack may run on ("dev", "local-db", …): the values files DevHub reports. Only the profile names are
  // kept: the answer lists the named values too (without their values), which nobody here needs.
  async profiles(): Promise<DevHubAnswer<string[]>> {
    const files = await this.call<{ file: string }[]>("GET", "/config/secrets");

    return files.ok ? { ok: true, value: [...new Set(files.value.map((entry) => entry.file))] } : files;
  }

  start(request: StartStackRequest): Promise<DevHubAnswer<unknown>> {
    return this.call("POST", "/stack", request);
  }

  // A local branch's commits as a git bundle (`git bundle create <tip ref> ^<base>`): DevHub verifies it against its reference clone, checks it out in a clone of its own
  // under the stack's folder and answers the worktree it will build. Never written into a person's repo. The stack's start names it in `sources`.
  importSource(source: SourceBundle, bundle: Uint8Array): Promise<DevHubAnswer<ImportedSource>> {
    const query = `repo=${encodeURIComponent(source.repo)}&base=${encodeURIComponent(source.base)}&sha=${encodeURIComponent(source.sha)}`;

    return this.call("POST", `/repos/import?${query}`, bundle, IMPORT_TIMEOUT_MS);
  }

  status(): Promise<DevHubAnswer<StackStatus>> {
    return this.call("GET", "/stack");
  }

  logs(service: string, lines: number, error: boolean): Promise<DevHubAnswer<StackLog>> {
    return this.call("GET", `/stack/logs/${encodeURIComponent(service)}?lines=${lines}&error=${error}`);
  }

  stop(owner: string): Promise<DevHubAnswer<StackStopped>> {
    return this.call("DELETE", `/stack?owner=${encodeURIComponent(owner)}`);
  }

  secretNames(): Promise<DevHubAnswer<{ names: string[] }>> {
    return this.call("GET", "/secrets/names");
  }

  // One value, for PowerLoom to type into its browser or fill into an http_request; never shown to an agent.
  secretValue(name: string): Promise<DevHubAnswer<{ value: string }>> {
    return this.call("GET", `/secrets/value?name=${encodeURIComponent(name)}`);
  }

  // Every value PowerLoom's browser replaces in what it answers (not the URLs).
  redactionValues(): Promise<DevHubAnswer<{ values: string[] }>> {
    return this.call("GET", "/secrets/redaction");
  }

  private async call<T>(method: string, path: string, body?: unknown, timeoutMs = REQUEST_TIMEOUT_MS): Promise<DevHubAnswer<T>> {
    const response = await this.send(method, path, body, timeoutMs);

    if (response instanceof Error) {
      return { ok: false, message: `DevHub at ${this.url} doesn't answer (${response.message}). Someone has to start ${DEVHUB_SCRIPT} on the host.`, denied: false };
    }

    return answerOf<T>(response);
  }

  private async send(method: string, path: string, body: unknown, timeoutMs: number): Promise<Response | Error> {
    const headers: Record<string, string> = { Authorization: `Bearer ${this.token}` };

    if (body !== undefined) {
      headers["Content-Type"] = body instanceof Uint8Array ? "application/octet-stream" : "application/json";
    }

    try {
      return await this.fetcher(`${this.url}${path}`, { method, headers, body: bodyText(body), signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      return error as Error;
    }
  }
}

function bodyText(body: unknown): BodyInit | undefined {
  if (body === undefined) {
    return undefined;
  }

  return body instanceof Uint8Array ? (body as unknown as BodyInit) : JSON.stringify(body);
}

async function answerOf<T>(response: Response): Promise<DevHubAnswer<T>> {
  if (response.status === 401) {
    return { ok: false, message: "DevHub refused the token: the vault's DevHub token (Settings) must be the dev-secrets value dev-hub-token.", denied: true };
  }

  const text = await response.text();

  if (!response.ok) {
    return { ok: false, message: problemText(text, response), denied: false };
  }

  return { ok: true, value: (text ? JSON.parse(text) : null) as T };
}

// DevHub answers errors as problem details; their `detail` is the sentence for the agent.
function problemText(text: string, response: Response): string {
  try {
    const problem = JSON.parse(text) as { detail?: string; title?: string };

    return problem.detail ?? problem.title ?? `${response.status} ${response.statusText}`;
  } catch {
    return `${response.status} ${response.statusText}: ${text.slice(0, 300)}`;
  }
}
