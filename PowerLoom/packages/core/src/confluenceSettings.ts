import type { PowerLoomDb } from "@powerloom/db";
import type { ConfluenceSettings } from "./models/ConfluenceSettings";
import type { ConfluenceView } from "./models/ConfluenceView";
import type { LegacyConfluence } from "./models/LegacyConfluence";
import { OPERATIONS_KEY } from "./operationsSettings";
import { readConfluenceStatus, readValue, vaultSettingKey } from "./settings";

// Per vault (user decision 2026-11-09): the key is `vault:<name>:confluence` in PowerLoom's `config` table; PowerLoom's API
// saves it. A vault that never saved one falls back to the old PowerLoom-wide account, so nothing breaks.
const CONFLUENCE_SETTING = "confluence";

type Env = Readonly<Record<string, string | undefined>>;

// The site and account the old global Settings saved, in the `operations` record; nothing writes them any more.
interface LegacyOperations {
  confluenceSite?: string | null;
  confluenceEmail?: string | null;
}

const NO_CONFLUENCE: ConfluenceSettings = { enabled: false, site: "", email: "", apiToken: "" };

// Null until the vault's integration was saved once.
export async function readConfluenceSettings(db: PowerLoomDb, vault: string): Promise<ConfluenceSettings | null> {
  const stored = await readValue<Partial<ConfluenceSettings>>(db, vaultSettingKey(vault, CONFLUENCE_SETTING));

  return stored ? { ...NO_CONFLUENCE, ...stored } : null;
}

/** What applies to the vault: its own settings once saved, else the old PowerLoom-wide account. */
export async function readEffectiveConfluence(db: PowerLoomDb, vault: string, env: Env = process.env): Promise<ConfluenceSettings> {
  return (await readConfluenceSettings(db, vault)) ?? (await readLegacyConfluence(db, env)).settings;
}

/** The old PowerLoom-wide account: what the old Settings saved, over the API's env defaults, over this process's env. */
export async function readLegacyConfluence(db: PowerLoomDb, env: Env = process.env): Promise<LegacyConfluence> {
  const saved = (await readValue<LegacyOperations>(db, OPERATIONS_KEY)) ?? {};
  const status = await readConfluenceStatus(db);
  const token = env.CONFLUENCE_API_TOKEN?.trim() ?? "";

  return {
    settings: {
      enabled: true,
      site: trustedSite(saved.confluenceSite || status?.site || env.CONFLUENCE_SITE) ?? "",
      email: (saved.confluenceEmail || status?.email || env.CONFLUENCE_EMAIL || "").trim(),
      apiToken: token,
    },
    tokenSet: token.length > 0 || status?.tokenSet === true,
  };
}

export async function readConfluenceView(db: PowerLoomDb, vault: string, env: Env = process.env): Promise<ConfluenceView> {
  const stored = await readConfluenceSettings(db, vault);

  if (stored) {
    return { enabled: stored.enabled, site: stored.site, email: stored.email, hasToken: stored.apiToken.length > 0, usesFallback: false };
  }

  const { settings, tokenSet } = await readLegacyConfluence(db, env);

  return { enabled: settings.enabled, site: settings.site, email: settings.email, hasToken: tokenSet, usesFallback: true };
}

// Token, account and a trusted https site are all there.
export function isConfluenceConfigured(settings: ConfluenceSettings): boolean {
  return settings.email.trim().length > 0 && settings.apiToken.trim().length > 0 && isTrustedSite(settings.site);
}

// Switched on and complete: only then are linked pages fetched and the agents' Confluence tools usable.
export function isConfluenceActive(settings: ConfluenceSettings): boolean {
  return settings.enabled && isConfluenceConfigured(settings);
}

// What a page fetch or an agent's Confluence tool says while the vault's integration can't run; null when it can. The same
// words as PowerLoom's ConfluenceSettings.ProblemOf.
export function confluenceProblem(settings: ConfluenceSettings, vault: string): string | null {
  if (!settings.enabled) {
    return `Confluence is off for ${vault}: switch it on in Configuration → Integrations.`;
  }

  return isConfluenceConfigured(settings) ? null : `Confluence of ${vault} is incomplete: it needs the site (an https address), the account email and the API token in Configuration → Integrations.`;
}

/** The site without trailing slashes; "" is no site. */
export function trustedSite(value: string | undefined | null): string | null {
  return value?.trim().replace(/\/+$/, "") || null;
}

function isTrustedSite(value: string): boolean {
  const site = value.trim();

  if (!URL.canParse(site)) {
    return false;
  }

  const url = new URL(site);

  return url.protocol === "https:" && !url.username && !url.password;
}
