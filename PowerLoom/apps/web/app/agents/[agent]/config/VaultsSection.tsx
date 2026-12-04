import { SwitchField } from "@/components/SwitchField";
import { VAULT_ACCESS_FIELDS } from "@/lib/vaultAccessForm";

// The Chat agent's Vaults setting (user decision 2026-12-03): a chat uses its own vault, and per vault a person switches
// on the other vaults its chats may also use. Agent runs keep to their own vault whatever is set here.
export function VaultsSection({ vaults, access }: { vaults: string[]; access: Record<string, string[]> }) {
  return (
    <section className="panel config-section vault-access">
      <h3>Vaults <small>what a chat may use besides its own vault</small></h3>
      {vaults.length < 2 ? <p className="hint">Only one vault is active, so a chat uses that one.</p> : vaults.map((vault) => <VaultAccess key={vault} vault={vault} others={vaults.filter((other) => other !== vault)} allowed={access[vault] ?? []} />)}
    </section>
  );
}

function VaultAccess({ vault, others, allowed }: { vault: string; others: string[]; allowed: string[] }) {
  return (
    <div className="vault-access-vault">
      <input type="hidden" name={VAULT_ACCESS_FIELDS.vault} value={vault} />
      <h4>Chats in {vault}</h4>
      {others.map((other) => <SwitchField key={other} name={VAULT_ACCESS_FIELDS.allowed(vault)} value={other} label={other} defaultChecked={allowed.includes(other)} />)}
    </div>
  );
}
