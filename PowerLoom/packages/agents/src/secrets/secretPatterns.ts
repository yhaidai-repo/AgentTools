// What may not leave the runner in a copy for the sandbox or into a stored text: files that hold secrets by their name (the kinds
// the runtime's secretsGuard keeps agents' tools away from, and the files tools keep sign-ins in) and text that holds a key, a
// token, a password or a connection string. A file is left out of a copy, never edited; a text is scrubbed (scrubSecrets).

/** Larger files are not read for a scan, so they are left out. */
export const MAX_SCANNED_BYTES = 1024 * 1024;

export const SCRUBBED = "[secret removed]";

const SECRET_NAMES = [
  /^\.env(?!\.(?:example|sample|template)$)(?:\.[\w.-]+)?$/i,
  /\.(?:pem|key|pfx|p12)$/i,
  /^appsettings\.[\w.-]+\.json$/i,
  /^secrets\.json$/i,
  /^\.git-credentials$/i,
  /^\.credentials\.json$/i,
  /^settings\.local\.json$/i,
  /^\.mcp\.json$/i,
  /^\.npmrc$/i,
  /^nuget\.config$/i,
  /^auth\.json$/i,
];

// A name that says it holds a secret: api_key, ANTHROPIC_API_KEY, GITHUB_TOKEN, ADO_PAT, client_secret, password.
const SECRET_NAME = String.raw`(?<![A-Za-z0-9_.-])[A-Za-z0-9_.-]{0,64}(?:token|secret|passw(?:or)?d|apikey|[_-]key|_pat(?![A-Za-z])|\bpat(?![A-Za-z]))[A-Za-z0-9_]{0,64}`;
const UPPER_SECRET_NAME = String.raw`\b[A-Z0-9_]{0,64}(?:TOKEN|SECRET|PASSWORD|API_KEY|_KEY|_PAT)[A-Z0-9_]{0,64}`;

const SECRET_TEXT = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g,
  // A connection string's secret part: Password=…, AccountKey=…, SharedAccessKey=…, Pwd=…
  /\b(?:Password|Pwd|AccountKey|SharedAccessKey|SharedAccessSignature)\s*=\s*[^;\s'"]{4,}/gi,
  /\b(?:ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{20,}/g,
  /\bsk-[A-Za-z0-9_-]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]*/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{24,}/gi,
  /\bBasic\s+[A-Za-z0-9+/]{16,}={0,2}/gi,
  // A URL with a sign-in in it: https://user:password@host/…
  /\b[a-z][a-z0-9+.-]{0,31}:\/\/[^\s/:@'"]+:[^\s/@'"]+@/gi,
  // A named secret with a quoted value, in any case: "GITHUB_TOKEN": "…", api_key = '…', ADO_PAT: "…"
  new RegExp(String.raw`${SECRET_NAME}["']?\s*[:=]\s*["'][^"'\s]{12,}["']`, "gi"),
  // An environment-style line with an unquoted value: ANTHROPIC_API_KEY=…
  new RegExp(String.raw`${UPPER_SECRET_NAME}\s*=\s*[A-Za-z0-9_\-./+=]{12,}`, "g"),
];

export function isSecretFileName(name: string): boolean {
  return SECRET_NAMES.some((pattern) => pattern.test(name));
}

export function containsSecret(text: string): boolean {
  return SECRET_TEXT.some((pattern) => text.search(pattern) >= 0);
}

/** The text with every secret-looking part replaced by a marker, so what is stored or logged carries none. */
export function scrubSecrets(text: string): string {
  return SECRET_TEXT.reduce((scrubbed, pattern) => scrubbed.replace(pattern, SCRUBBED), text);
}
