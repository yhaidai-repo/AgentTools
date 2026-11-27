import { createHash } from "node:crypto";
import type { ActionFile } from "./models/ActionFile";

export function filesHash(files: ActionFile[]): string {
  const hash = createHash("sha256");

  // Each file's path and length come before its content, so no two sets of files give the same bytes.
  for (const file of files) {
    hash.update(`${file.path}\0${file.content.length}\0`).update(file.content);
  }

  return hash.digest("hex");
}
