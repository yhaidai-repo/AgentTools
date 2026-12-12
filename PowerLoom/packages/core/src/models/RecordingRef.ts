import type { RecordingKind } from "./RecordingKind";

// Which recording file a path the browser service listed points at: the run, its case, the file's path in the case and what it is.
export interface RecordingRef {
  runId: number;
  caseName: string;
  file: string;
  kind: RecordingKind;
}
