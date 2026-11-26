import { configUrl } from "@/lib/configUrl";
import { ExternalLink, appHref } from "@powerloom/ui";

// What every page shows while PowerLoom has no vault (user decision 2026-10-06); vaults are added in the Configuration app.
export function NoVault({ title }: { title: string }) {
  return (
    <>
      <h1>{title}</h1>
      <div className="card placeholder">
        <p>No vault yet. A vault is a folder inside the vaults root with its docs, drafts and registers; PowerLoom pulls its PBIs, runs its agents and keeps its notes per vault.</p>
        <ExternalLink className="button" href={appHref("config", configUrl(), "/settings")}>Add a vault in Configuration ↗</ExternalLink>
      </div>
    </>
  );
}
