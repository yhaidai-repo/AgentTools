import { win32 } from "node:path";
import type { HostFolder } from "../models/HostFolder";
import { REDACTED, redactPasswords } from "./redactPasswords";

// Secrets that reach error messages and typed text besides passwords. Where a name comes before the value, it stays.
const SECRETS: [RegExp, string][] = [
  [/\b(bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, `$1${REDACTED}`],
  [/\bsk-[A-Za-z0-9_-]{16,}/g, REDACTED],
  [/\bgh[pousr]_[A-Za-z0-9]{16,}/g, REDACTED],
  [/\bgithub_pat_\w{16,}/g, REDACTED],
  [/\bxox[abpr]-[A-Za-z0-9-]{8,}/g, REDACTED],
  [/\bAKIA[0-9A-Z]{16}/g, REDACTED],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, REDACTED],
  [/\b((?:AccountKey|SharedAccessKey|SharedAccessSignature)=)[^;\s'"]+/gi, `$1${REDACTED}`],
  [/([?&]sig=)[^&;\s'"]+/gi, `$1${REDACTED}`],
  // The password of a URL such as postgres://user:password@host.
  [/(:\/\/[^/\s:@'"]*:)[^/\s'"?#]+@/g, `$1${REDACTED}@`],
];

/** The text without secret values, and with the user's PC folders named by what they are (`<vaults>`, `<repos>`). */
export function redactSecrets(text: string, hostFolders: HostFolder[]): string {
  return withoutHostPaths(withoutSecrets(redactPasswords(text)), hostFolders);
}

function withoutSecrets(text: string): string {
  return SECRETS.reduce((result, [secret, replacement]) => result.replace(secret, replacement), text);
}

// The longest root first: a folder inside another keeps its own name.
function withoutHostPaths(text: string, folders: HostFolder[]): string {
  const innermostFirst = [...folders].sort((a, b) => b.hostRoot.length - a.hostRoot.length);

  return innermostFirst.reduce(withoutHostRoot, text);
}

function withoutHostRoot(text: string, { hostRoot, mount }: HostFolder): string {
  const root = hostRoot.trim().replace(/[\\/]+$/, "");

  // The mount is named for what it holds (/vaults, /repos); win32 reads a mount written with either slash.
  return root ? text.replace(hostRootPattern(root), `<${win32.basename(mount)}>`) : text;
}

// Either slash, also doubled as JSON writes a backslash; any letter case, as Windows compares paths. A folder whose
// name only starts like the root (D:/Claude2, D:/Claude.old) is another folder.
function hostRootPattern(root: string): RegExp {
  const source = root.split(/[\\/]+/).map(escaped).join("[\\\\/]+");

  return new RegExp(`${source}(?![\\w-]|\\.\\w)`, "gi");
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
