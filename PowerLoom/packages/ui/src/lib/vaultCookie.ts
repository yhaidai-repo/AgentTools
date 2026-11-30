// The selected vault (user decision 2026-10-05): one choice for every page and every app, like an account. The cookie
// is shared by the apps because cookies ignore ports (all of them are opened on 127.0.0.1).
export const VAULT_COOKIE = "powerloom_vault";

// Remembered choices live in cookies, so the server renders a page with them at once (no unfiltered first paint).
export const COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

// The cookie text that makes `vault` the selected one in every app.
export function vaultCookieText(vault: string): string {
  return `${VAULT_COOKIE}=${encodeURIComponent(vault)}; path=/; max-age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`;
}
