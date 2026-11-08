import { isAdoActive, listVaultRepos, readAdoSettings, readRepoCommandSettings } from "@powerloom/core";
import { RepositoriesPanel } from "@/app/settings/RepositoriesPanel";
import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ show?: string }>;

// The repositories of the vault, all, on or off (?show=); each repo has its own switch.
export default async function ReposPage({ searchParams }: { searchParams: SearchParams }) {
  const db = getDb();
  const current = await currentVault();

  if (!current) {
    return <NoVault title="Repos" />;
  }

  const { show } = await searchParams;

  return <RepositoriesPanel repos={await listVaultRepos(db, current)} commands={await readRepoCommandSettings(db, current)} reposRoot={process.env.REPOS_ROOT?.trim() || null} adoActive={isAdoActive(await readAdoSettings(db, current))} show={["on", "off"].includes(show ?? "") ? show! : "all"} />;
}
