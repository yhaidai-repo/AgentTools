import { withServiceToken } from "@powerloom/client";
import type { ReportBugRequest } from "./models/ReportBugRequest";

// The one way a bug leaves an agent run: PowerLoom's bug endpoint, the same path a chat's bug_report takes (user decision 2026-11-11).
// The request identity makes a replayed call (a resumed run, a retry after a lost response) return the bug it made. Returns the
// bug's page, PBI-<adoId>.
export async function postBug(powerloomUrl: string, request: ReportBugRequest, fetcher: typeof fetch = fetch): Promise<string> {
  const response = await withServiceToken(fetcher)(`${powerloomUrl}/api/bugs`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(request) });

  if (!response.ok) {
    throw new Error(`PowerLoom refused the bug "${request.title}": ${response.status} ${(await response.text()).slice(0, 300)}`);
  }

  const created = (await response.json()) as { adoId: number };

  return `PBI-${created.adoId}`;
}
