import type { FactProposalInput, Outcome, ProposedFact } from "@powerloom/core";

// The one way a fact proposal leaves an agent run: PowerLoom's fact endpoint, the same path a chat's fact_propose takes. The
// endpoint asks the user and writes nothing; a proposal that is still waiting comes back as the same question, so a
// replayed call (a resumed run) asks nothing twice.
export async function postFactProposal(powerloomUrl: string, vault: string, proposal: FactProposalInput, fetcher: typeof fetch = fetch): Promise<Outcome<ProposedFact>> {
  const response = await fetcher(`${powerloomUrl}/api/vaults/${encodeURIComponent(vault)}/fact-proposals`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(proposal) });

  if (!response.ok) {
    return { ok: false, error: await problemText(response) };
  }

  return { ok: true, value: (await response.json()) as ProposedFact };
}

async function problemText(response: Response): Promise<string> {
  const text = await response.text();

  try {
    return (JSON.parse(text) as { detail?: string }).detail ?? `PowerLoom answered ${response.status}.`;
  } catch {
    return `PowerLoom answered ${response.status}: ${text.slice(0, 300)}`;
  }
}
