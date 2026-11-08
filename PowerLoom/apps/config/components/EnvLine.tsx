import { readConfluenceStatus, type ConfluenceStatus } from "@powerloom/core";
import { getDb } from "@/lib/db";

// The foot of every page: what only the .env sets.
export async function EnvLine() {
  return <p className="env-line">From .env, restart to change: backlog vault <code>{process.env.VAULT_PATH ?? "not set"}</code> (a folder per vault) · Confluence API token <ConfluenceToken status={await readConfluenceStatus(getDb())} /></p>;
}

// As the API reported it at startup (it holds the token). The site and account are Settings now, on the Integrations page.
function ConfluenceToken({ status }: { status: ConfluenceStatus | null }) {
  if (!status) {
    return <>unknown (restart the API)</>;
  }

  return status.tokenSet ? <>set</> : <span className="text-warn">missing (CONFLUENCE_API_TOKEN)</span>;
}
