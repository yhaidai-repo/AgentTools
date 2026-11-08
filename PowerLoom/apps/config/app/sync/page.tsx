import { isAdoActive, isGitHubActive, listVaultRepos, readAdoSettings, readGitHubSettings } from "@powerloom/core";
import { SyncTab } from "@/app/settings/SyncTab";
import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

// The syncs of the vault picked in the other apps' top bar: each switch in its card's head, its Save at its foot.
export default async function SyncPage() {
  const db = getDb();
  const current = await currentVault();

  if (!current) {
    return <NoVault title="Sync" />;
  }

  const ado = await readAdoSettings(db, current);
  const github = await readGitHubSettings(db, current);

  return <SyncTab db={db} current={current} ado={isAdoActive(ado) ? ado : null} github={isGitHubActive(github) ? github : null} repos={await listVaultRepos(db, current)} />;
}
