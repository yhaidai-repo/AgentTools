import type { PowerLoomDb } from "@powerloom/db";
import { z } from "zod";
import type { BrowserSettings } from "./models/BrowserSettings";
import { readValue, saveValue, vaultSettingKey } from "./settings";

export const BROWSER_KEY = "browser";
// What the browser egress proxy's OriginAllowlist matches: a scheme, a host (a name with `*.` or `*` inside a label, an
// IPv4 address, or a bracketed IPv6 one) and an optional port; nothing after it.
const ORIGIN = /^(https?):\/\/(\[[0-9a-f:]+\]|[a-z0-9*]([a-z0-9*.-]*[a-z0-9])?)(:(\d{1,5}))?$/;
// A case reaches a handful of apps; the bound only keeps a pasted list from growing without end.
const MAX_ORIGINS = 50;
const ORIGIN_HINT = "give origins like http://localhost:5000, https://app.example.com or http://web:3000 (PowerLoom itself)";
const DEFAULT_BROWSER_SETTINGS: BrowserSettings = { enabled: false, allowedOrigins: [] };

export async function readBrowserSettings(db: PowerLoomDb, vault: string): Promise<BrowserSettings> {
  const stored = await readValue<Partial<BrowserSettings>>(db, vaultSettingKey(vault, BROWSER_KEY));

  return { ...DEFAULT_BROWSER_SETTINGS, ...stored };
}

export async function saveBrowserSettings(db: PowerLoomDb, vault: string, settings: BrowserSettings): Promise<void> {
  await saveValue(db, vaultSettingKey(vault, BROWSER_KEY), settings);
}

/** Why an entry is not an origin the proxy would match, or null when it is one. */
export function originProblem(entry: string): string | null {
  const match = ORIGIN.exec(entry);

  if (!match) {
    return `Not an origin: ${entry}; ${ORIGIN_HINT}.`;
  }

  if (match[2].replace(/[*.]/g, "") === "") {
    return `${entry} would allow every host; ${ORIGIN_HINT}.`;
  }

  return Number(match[5] ?? "1") > 65_535 ? `Not a port: ${entry}.` : null;
}

/** The origins as the proxy compares them: trimmed, lower-case, without a trailing slash, empties or repeats. */
export function normalizeOrigins(entries: string[]): string[] {
  const origins = entries.map((entry) => entry.trim().toLowerCase().replace(/\/+$/, "")).filter((entry) => entry.length > 0);

  return [...new Set(origins)];
}

/** Why the list cannot be saved, or null: the first bad entry, or too many. */
export function originsProblem(origins: string[]): string | null {
  const problem = origins.map(originProblem).find((found) => found !== null);

  if (problem) {
    return problem;
  }

  return origins.length > MAX_ORIGINS ? `At most ${MAX_ORIGINS} browser origins.` : null;
}

/** The full origin list as a command's input, normalized before it is checked. */
export const originsInput = z.array(z.string()).transform(normalizeOrigins).superRefine((origins, context) => {
  const problem = originsProblem(origins);

  if (problem) {
    context.addIssue({ code: "custom", message: problem });
  }
});
