import type { SensitiveType } from "@powerloom/core";
import type { SensitiveRule } from "./models/SensitiveRule";
import type { VaultRules } from "./models/VaultRules";

// Only the part that identifies something matches, not its surroundings, so the page around it stays readable: the host of
// a URL without its scheme, the value of `password=...` without the word. Secrets go by shape: their real values would land
// in the run's trace if they were put in the page script.
const TOP_LEVEL = "com|net|org|edu|gov|io|ai|co|dev|app|cloud|local|internal|intranet|lan|corp|test";
const OCTET = "(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)";

export const NO_VAULT_RULES: VaultRules = { patterns: [], labels: [], valueSelectors: [], sectionSelectors: [], wholeSelectors: [] };

export const SENSITIVE_RULES: Record<SensitiveType, SensitiveRule> = {
  hostnames: {
    patterns: [
      /(?<=\bhttps?:\/\/)[^\s/:?#"'<>]+/gi,
      new RegExp(`\\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:${TOP_LEVEL})\\b`, "g"),
      new RegExp(`\\b(?:${OCTET}\\.){3}${OCTET}\\b`, "g"),
      /\blocalhost\b/gi,
    ],
    labels: ["Host", "Hostname", "Host name"],
  },
  "server-names": {
    patterns: [
      /\b[a-z0-9][a-z0-9-]*(?=:\d{4,5}\b)/gi,
      /(?<=\b(?:Server|Data Source|Host)=)[^;\s]+/gi,
      /\\\\[A-Za-z0-9._-]+/g,
      /\b[A-Z0-9]+(?:-[A-Z0-9]+)*-(?:SQL|DB|SRV|VM)\d*\b(?:-[A-Za-z0-9]+)*/g,
    ],
    labels: ["Server", "Server name", "Data source"],
  },
  secrets: {
    patterns: [
      /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
      /\bsk-[A-Za-z0-9_-]{20,}/g,
      /\bAKIA[0-9A-Z]{16}\b/g,
      /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
      /(?<=\b(?:Bearer|Basic)\s+)[A-Za-z0-9+/._=-]{16,}/g,
      /\b[A-Fa-f0-9]{32,}\b/g,
      /(?<=\b(?:password|pwd|secret|token|api[_-]?key)\s*[=:]\s*)\S+/gi,
    ],
    labels: ["Password", "Token", "API key", "Client secret", "Connection string"],
  },
  addresses: {
    patterns: [
      /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
      /\b\d{1,6}\s+(?:[A-Z][A-Za-z.'-]*\s+){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct|Way|Highway|Hwy|Place|Pl|Parkway|Pkwy)\b\.?/g,
      /\b[A-Z][A-Za-z .'-]+,\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/g,
    ],
    labels: ["Address", "Street", "Zip", "Zip Code", "Postal Code", "Email", "E-mail"],
  },
  "real-names": {
    patterns: [],
    labels: ["First Name", "Middle Name", "Last Name", "Full Name", "Contact Person"],
  },
  phi: { patterns: [], labels: [] },
};

/** The rules plus the names found on this page, each matched as written, whatever whitespace separates its words, and what
 *  the vault adds for its own types. */
export function detectionWithNames(types: readonly SensitiveType[], names: readonly string[], vaultRules: VaultRules = NO_VAULT_RULES) {
  const detection = detectionOf(types);

  return {
    patterns: [...detection.patterns, ...vaultRules.patterns, ...names.map(namePattern)],
    labels: [...detection.labels, ...vaultRules.labels],
    valueSelectors: vaultRules.valueSelectors,
    sectionSelectors: vaultRules.sectionSelectors,
    wholeSelectors: vaultRules.wholeSelectors,
  };
}

function namePattern(name: string) {
  return { source: escapeRegex(name).replace(/\s+/g, "\\s+"), flags: "g" };
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** What the page script looks for: the types' rules together, patterns as text so they can travel into the page. */
export function detectionOf(types: readonly SensitiveType[]) {
  const rules = types.map((type) => SENSITIVE_RULES[type]);

  return {
    patterns: rules.flatMap((rule) => rule.patterns).map(({ source, flags }) => ({ source, flags })),
    labels: rules.flatMap((rule) => rule.labels),
  };
}
