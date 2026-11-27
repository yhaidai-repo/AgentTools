import type { HostFolder } from "../models/HostFolder";
import type { TextCleaner } from "../models/TextCleaner";
import { redactSecrets } from "../redaction/redactSecrets";

const BROKEN_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

// Redacted before it is cut, so a cut never leaves part of a secret unrecognised. PowerLoom can't store a NUL or half
// a surrogate pair, which a cut can leave behind.
export function textCleaner(hostFolders: HostFolder[]): TextCleaner {
  return (text, maxChars) => redactSecrets(text.replaceAll("\0", ""), hostFolders).slice(0, maxChars).replace(BROKEN_SURROGATE, "\uFFFD");
}
