// Filters that are one choice across pages: the period for Dashboard, Agents, Tasks and Vault (user decision 2026-10-02),
// remembered per vault (user decision 2026-10-18).
export const SHARED_FILTERS = ["range"];

// The cookie names and lifetime are shared with the other apps (packages/ui): the vault cookie is one for all of them.
export { COOKIE_MAX_AGE_SECONDS, VAULT_COOKIE } from "@powerloom/ui";

export function pageFilterCookie(pathname: string): string {
  return `powerloom_filters${pathname.replace(/[^a-z0-9]+/gi, "_")}`;
}

export function sharedFilterCookie(name: string, vault: string): string {
  return `powerloom_shared_${name}_${vault.replace(/[^a-z0-9]+/gi, "_")}`;
}
