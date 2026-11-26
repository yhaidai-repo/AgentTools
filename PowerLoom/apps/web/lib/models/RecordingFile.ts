import type { FileHandle } from "node:fs/promises";
import type { RecordingKind } from "@powerloom/core";

// One recording the web app serves, already opened and checked: the handle to read and close, its case and its path in
// the case (`shots/after.png`), what it is, its size and type.
export interface RecordingFile {
  handle: FileHandle;
  caseName: string;
  file: string;
  kind: RecordingKind;
  bytes: number;
  contentType: string;
}
