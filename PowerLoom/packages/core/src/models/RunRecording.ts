import type { RecordingKind } from "./RecordingKind";

// One file a run's browser case recorded (KI-030): the case's folder name, the file's path in it (`shots/after.png`), what it is and its size.
export interface RunRecording {
  caseName: string;
  file: string;
  kind: RecordingKind;
  bytes: number;
}
