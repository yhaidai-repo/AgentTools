import type { SnapshotScreen } from "@agenttools/runtime";
import { posix } from "node:path";
import { containsSecret, isSecretFileName, MAX_SCANNED_BYTES } from "../secrets/secretPatterns";

/** What a snapshot of uncommitted edits leaves out, by the same rules as a sandbox copy: a file too big to scan (never hashed into the clone), and a file that is a
 *  secret by its name or its text. */
export const SNAPSHOT_SCREEN: SnapshotScreen = {
  maxBytes: MAX_SCANNED_BYTES,
  isSecret: async (path, text) => isSecretFileName(posix.basename(path)) || containsSecret(await text()),
};
