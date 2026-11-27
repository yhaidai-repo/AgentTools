import { AutoRefresh } from "@/components/AutoRefresh";
import { NoVault } from "@/components/NoVault";
import { RememberFilters } from "@/components/RememberFilters";
import { currentVault, vaultRootOf } from "@/lib/currentVault";
import { rememberedParams } from "@/lib/rememberedFilters";
import { CodeRulesTab } from "./CodeRulesTab";
import { MaintenanceTab } from "./MaintenanceTab";
import { UsageTab } from "./UsageTab";
import { DEFAULT_VAULT_TAB, VAULT_TABS, VaultTabs } from "./VaultTabs";
import { GRID_REFRESH_MS } from "@/lib/gridRefresh";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ tab?: string; range?: string; agent?: string; unused?: string; page?: string; size?: string; register?: string; show?: string; note?: string; category?: string; rules?: string; q?: string }>;

// The selected vault (user decision 2026-10-05; before, the one docs vault), in tabs (user decision 2026-10-05): Usage (what the
// tech-writer wrote, most used and unused notes), Maintenance (jobs, WWW records, known issues, open questions, trash) and Code rules (every rule of the code-rules notes).
export default async function VaultPage({ searchParams }: { searchParams: SearchParams }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Vault" />;
  }

  const root = vaultRootOf(vault);

  if (!root) {
    return <><h1>Vault</h1><p className="result-error">The vaults root isn&apos;t mounted for the web (VAULTS_DIR).</p></>;
  }

  const params = await rememberedParams("/vault", await searchParams);
  const tab = VAULT_TABS.find((choice) => choice.key === params.tab)?.key ?? DEFAULT_VAULT_TAB;
  const tabs = <VaultTabs active={tab} />;

  return (
    <>
      <div className="page-head"><h1>Vault</h1><AutoRefresh active intervalMs={GRID_REFRESH_MS} /></div>
      <RememberFilters vault={vault} />
      {tab === "maintenance" && <MaintenanceTab root={root} vault={vault} params={params} tabs={tabs} />}
      {tab === "rules" && <CodeRulesTab root={root} vault={vault} params={params} tabs={tabs} />}
      {tab === "usage" && <UsageTab root={root} vault={vault} params={params} tabs={tabs} />}
    </>
  );
}
