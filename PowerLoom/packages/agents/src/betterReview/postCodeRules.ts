import { postPowerLoom } from "../powerloomPost";
import type { AppendCodeRulesBody } from "./models/AppendCodeRulesBody";
import type { AppendedCodeRulesAnswer } from "./models/AppendedCodeRulesAnswer";

// The one way code rules reach a vault's notes: PowerLoom's API appends them under the note's lock and numbers them (the agent runner
// never writes a note itself). A refusal (a vault that isn't mounted, a note that stays busy, a rule the API rejects) is an answer, not
// an error: the review keeps the rules in its details and says so.
export async function postCodeRules(powerloomUrl: string, vault: string, body: AppendCodeRulesBody, fetcher: typeof fetch = fetch): Promise<AppendedCodeRulesAnswer> {
  const answer = await postPowerLoom<{ path: string; ids: string[] }>(powerloomUrl, vault, "code-rules/append", body, fetcher);

  return answer.ok ? { ok: true, path: answer.value.path, ids: answer.value.ids } : { ok: false, reason: answer.error };
}
