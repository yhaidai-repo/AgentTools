import type { AgentDefinition } from "@agenttools/config";
import type { Outcome } from "@powerloom/core";

/** The Chat agent's other-vaults setting of one vault, as Configuration → Agents posts it. */
export const CHAT_VAULT_FIELDS = {
  vault: "vault",
  allowed: "allowedVault",
};

/** The vaults a chat opened in `current` could use besides its own: every other active vault. */
export function otherVaults(active: string[], current: string): string[] {
  return active.filter((name) => name !== current);
}

/** The other vaults switched on for `current`; a vault no longer active is not shown, so it is left out. */
export function allowedVaultsOf(agent: AgentDefinition, current: string, active: string[]): string[] {
  const stored = agent.capabilities.vaultAccess?.[current] ?? [];

  return otherVaults(active, current).filter((name) => stored.includes(name));
}

/** The vault the form was shown for and the other vaults switched on, refused when one is not an active vault besides it. */
export function chosenVaults(form: FormData, active: string[]): Outcome<{ vault: string; allowed: string[] }> {
  const vault = String(form.get(CHAT_VAULT_FIELDS.vault) ?? "");

  if (!active.includes(vault)) {
    return { ok: false, error: `Vault ${vault || "(none)"} isn't active. Reload the page.` };
  }

  const allowed = form.getAll(CHAT_VAULT_FIELDS.allowed).map(String);
  const unknown = allowed.filter((name) => !otherVaults(active, vault).includes(name));

  if (unknown.length > 0) {
    return { ok: false, error: `Not an active vault besides ${vault}: ${unknown.join(", ")}. Reload the page.` };
  }

  return { ok: true, value: { vault, allowed } };
}

/** The agent with the other vaults of `vault` replaced; every other vault's entry and every other field stay. A vault with none is left out. */
export function withVaultAccess(agent: AgentDefinition, vault: string, allowed: string[]): AgentDefinition {
  const others = Object.entries(agent.capabilities.vaultAccess ?? {}).filter(([name]) => name !== vault);
  const vaultAccess = Object.fromEntries(allowed.length > 0 ? [...others, [vault, allowed]] : others);

  return { ...agent, capabilities: { ...agent.capabilities, vaultAccess } };
}
