import type { ScreenshotPolicy } from "./ScreenshotPolicy";

// What an agent's browser cases record (its Config options, KI-031): the video, the trace and which screenshots stay.
export interface RecordingSettings {
  video: boolean;
  trace: boolean;
  screenshots: ScreenshotPolicy;
}
