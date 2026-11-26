import type { RecordingKind } from "@powerloom/core";

// What a recording file's extension makes it, and the type it is served with.
export interface RecordingType {
  kind: RecordingKind;
  contentType: string;
}
