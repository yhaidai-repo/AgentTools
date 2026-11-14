import type { FactProposalInput, ProposedFact } from "@powerloom/core";
import type { PowerLoomAnswer } from "../models/PowerLoomAnswer";
import { postPowerLoom } from "../powerloomPost";

// The one way a fact proposal leaves an agent run: PowerLoom's fact endpoint, the same path a chat's fact_propose takes. The
// endpoint asks the user and writes nothing; a proposal that is still waiting comes back as the same question, so a
// replayed call (a resumed run) asks nothing twice.
export function postFactProposal(powerloomUrl: string, vault: string, proposal: FactProposalInput, fetcher: typeof fetch = fetch): Promise<PowerLoomAnswer<ProposedFact>> {
  return postPowerLoom<ProposedFact>(powerloomUrl, vault, "fact-proposals", proposal, fetcher);
}
