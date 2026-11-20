import { withServiceToken } from "@powerloom/client";
import type { PowerLoomAnswer } from "./models/PowerLoomAnswer";

// The one way an agent run posts to PowerLoom's API (`/api/vaults/{vault}/<route>`): the fact proposal, the vault review's fact changes, the
// code rules. Whatever goes wrong is an answer, never an exception: a refusal gives PowerLoom's reason and status, and a call that gets no
// answer (the network, a body that is not JSON) is a failure with no status, so a commit that already wrote notes is never cut short.
export function postPowerLoom<T>(powerloomUrl: string, vault: string, route: string, body: unknown, fetcher: typeof fetch = fetch): Promise<PowerLoomAnswer<T>> {
  return callPowerLoom<T>(powerloomUrl, "POST", `api/vaults/${encodeURIComponent(vault)}/${route}`, body, fetcher);
}

// The same for any route of the API under `powerloomUrl` (no leading slash in `path`) and either write method.
export async function callPowerLoom<T>(powerloomUrl: string, method: "POST" | "PUT", path: string, body: unknown, fetcher: typeof fetch = fetch): Promise<PowerLoomAnswer<T>> {
  try {
    const response = await withServiceToken(fetcher)(`${powerloomUrl}/${path}`, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

    return response.ok ? { ok: true, value: (await response.json()) as T } : { ok: false, error: await problemText(response), status: response.status };
  } catch (error) {
    return { ok: false, error: `PowerLoom gave no usable answer: ${error instanceof Error ? error.message : String(error)}`, status: null };
  }
}

async function problemText(response: Response): Promise<string> {
  const text = await response.text();

  try {
    const problem = JSON.parse(text) as { detail?: string; title?: string };

    return problem.detail ?? problem.title ?? `PowerLoom answered ${response.status}.`;
  } catch {
    return `PowerLoom answered ${response.status}: ${text.slice(0, 300)}`;
  }
}
