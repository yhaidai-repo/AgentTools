import type { AgentDefinition, AgentOptionSpec } from "@agenttools/config";
import { numberOption } from "../stage";
import type { RecordingSettings } from "./models/RecordingSettings";
import type { ScreenshotPolicy } from "./models/ScreenshotPolicy";

const OFF = 0;
const ON = 1;
const SCREENSHOTS_FAILED_ONLY = 1;
const SCREENSHOTS_ALWAYS = 2;
const ON_OFF = [{ value: ON, label: "On" }, { value: OFF, label: "Off" }];

// The recording options of the agents that drive the browser (autotest, demonstration; KI-031). The defaults are what
// every case recorded before they existed: video, trace and every screenshot. One autotest run recorded 85 MB.
export const RECORDING_OPTIONS: AgentOptionSpec[] = [
  {
    key: "recordVideo",
    label: "Browser video",
    description: "Record a video of each browser case (WebM, the viewport the browser service fixes). Off saves the most space; the trace still shows each step.",
    min: OFF,
    max: ON,
    default: ON,
    choices: ON_OFF,
  },
  {
    key: "recordScreenshots",
    label: "Browser screenshots",
    description: "Which screenshots a closed case keeps. The agent still sees every screenshot it takes; this decides what stays with the run. The Demonstration guide needs them kept.",
    min: OFF,
    max: SCREENSHOTS_ALWAYS,
    default: SCREENSHOTS_ALWAYS,
    choices: [{ value: SCREENSHOTS_ALWAYS, label: "Always" }, { value: SCREENSHOTS_FAILED_ONLY, label: "Only failed cases and bugs" }, { value: OFF, label: "Off" }],
  },
  {
    key: "recordTrace",
    label: "Browser trace",
    description: "Record a Playwright trace of each browser case (trace.zip: every action, the DOM and network, for the trace viewer). The biggest file of a case.",
    min: OFF,
    max: ON,
    default: ON,
    choices: ON_OFF,
  },
];

export function recordingSettingsOf(agent: AgentDefinition): RecordingSettings {
  return {
    video: numberOption(agent, "recordVideo", ON) !== OFF,
    trace: numberOption(agent, "recordTrace", ON) !== OFF,
    screenshots: screenshotPolicyOf(numberOption(agent, "recordScreenshots", SCREENSHOTS_ALWAYS)),
  };
}

function screenshotPolicyOf(value: number): ScreenshotPolicy {
  if (value === OFF) {
    return "off";
  }

  return value === SCREENSHOTS_FAILED_ONLY ? "failedOnly" : "always";
}
