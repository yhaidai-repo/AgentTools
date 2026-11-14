import type { components } from "@powerloom/client";
import type { PowerLoomAnswer } from "../models/PowerLoomAnswer";
import { postPowerLoom } from "../powerloomPost";

type Schemas = components["schemas"];

// The vault review's only way to change a fact (single write API rule), typed from PowerLoom's generated API schema (@powerloom/client's
// `components`; the calls themselves are the agents' plain posts, which never throw). PowerLoom edits the register note under its lock:
// a Stale fact gets its finding in the same call, and a fact no longer in the status the review read (Current) is a 409.
export function postFactStale(powerloomUrl: string, vault: string, change: Schemas["MarkFactStaleRequest"], fetcher: typeof fetch = fetch): Promise<PowerLoomAnswer<Schemas["ChangedFact"]>> {
  return postPowerLoom<Schemas["ChangedFact"]>(powerloomUrl, vault, "facts/stale", change, fetcher);
}

// A fact that still holds gets the vault's re-check period from today.
export function postFactRedate(powerloomUrl: string, vault: string, change: Schemas["RedateFactRequest"], fetcher: typeof fetch = fetch): Promise<PowerLoomAnswer<Schemas["ChangedFact"]>> {
  return postPowerLoom<Schemas["ChangedFact"]>(powerloomUrl, vault, "facts/redate", change, fetcher);
}

// A fact the review could not check: nothing changes in the register; PowerLoom records the decision that keeps it out of the review's list.
export function postFactUnchecked(powerloomUrl: string, vault: string, change: Schemas["UncheckFactRequest"], fetcher: typeof fetch = fetch): Promise<PowerLoomAnswer<Schemas["UncheckedFact"]>> {
  return postPowerLoom<Schemas["UncheckedFact"]>(powerloomUrl, vault, "facts/unchecked", change, fetcher);
}
