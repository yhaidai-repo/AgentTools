/** The Config form's field names for the Chat agent's Vaults setting. */
export const VAULT_ACCESS_FIELDS = {
  /** One per vault shown, with its name: the section was on the form. */
  vault: "vaultAccessVault",
  /** The switches of one vault, each posting another vault its chats may also use. */
  allowed: (vault: string) => `vaultAccess:${vault}`,
};

/**
 * The Vaults setting as the form posted it: per vault shown, the other vaults switched on; a vault with none is left
 * out. Null when the form had no Vaults section (every agent but the chat agent), so nothing changes.
 */
export function vaultAccessChoices(form: FormData): Record<string, string[]> | null {
  const vaults = form.getAll(VAULT_ACCESS_FIELDS.vault).map(String);

  if (vaults.length === 0) {
    return null;
  }

  const choices = vaults.map((vault) => [vault, allowedOthers(form, vault, vaults)] as const);

  return Object.fromEntries(choices.filter(([, allowed]) => allowed.length > 0));
}

// Only vaults the form showed count: a posted name of another vault, or the vault itself, is dropped.
function allowedOthers(form: FormData, vault: string, shown: string[]): string[] {
  return form.getAll(VAULT_ACCESS_FIELDS.allowed(vault)).map(String).filter((other) => other !== vault && shown.includes(other));
}
