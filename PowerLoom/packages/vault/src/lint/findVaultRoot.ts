import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

// PowerLoom installs POWERLOOM.md in every vault; an AGENTS.md alone also marks code repos, which are not vaults.
const VAULT_MARKER = "POWERLOOM.md";

// The nearest folder, from `folder` upwards, that is a PowerLoom vault; null when none is.
export function findVaultRoot(folder: string): string | null {
  if (existsSync(join(folder, VAULT_MARKER))) {
    return folder;
  }

  const parent = dirname(folder);

  return parent === folder ? null : findVaultRoot(parent);
}
