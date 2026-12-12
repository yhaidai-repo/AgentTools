import { appHref, type MentionHrefs } from "@powerloom/ui";
import { pbiResultPath, pbiUrl } from "./webUrl";

// The links of a PBI mention in agent-written text, built from the web app's address a server page read: nothing here
// reads the environment, so a client component can use it.
export function mentionHrefs(webBase: string): MentionHrefs {
  return {
    pbi: pbiUrl,
    pbiResult: (adoId, kind) => appHref("management", webBase, pbiResultPath(adoId, kind)),
  };
}
