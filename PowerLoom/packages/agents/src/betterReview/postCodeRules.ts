import type { AppendCodeRulesBody } from "./models/AppendCodeRulesBody";
import type { AppendedCodeRulesAnswer } from "./models/AppendedCodeRulesAnswer";

// The one way code rules reach a vault's notes: PowerLoom's API appends them under the note's lock and numbers them (the agent runner
// never writes a note itself). A refusal (a vault that isn't mounted, a note that stays busy, a rule the API rejects) is an answer, not
// an error: the review keeps the rules in its details and says so.
export async function postCodeRules(powerloomUrl: string, vault: string, body: AppendCodeRulesBody, fetcher: typeof fetch = fetch): Promise<AppendedCodeRulesAnswer> {
  const response = await fetcher(`${powerloomUrl}/api/vaults/${encodeURIComponent(vault)}/code-rules/append`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  if (response.ok) {
    const answer = (await response.json()) as { path: string; ids: string[] };

    return { ok: true, path: answer.path, ids: answer.ids };
  }

  const problem = (await response.json().catch(() => null)) as { detail?: string; title?: string } | null;

  return { ok: false, reason: problem?.detail ?? problem?.title ?? `PowerLoom answered ${response.status}` };
}
