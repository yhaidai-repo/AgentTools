import type { GuideGateReport } from "@powerloom/core";
import type { Raster } from "../media/models/Raster";
import type { RenderResult } from "../scenario/models/RenderResult";
import type { Scenario } from "../scenario/scenarioSchema";
import { MAX_DURATION_MS, MAX_FRAMES, MAX_GIF_BYTES, VIEWPORT } from "../scenario/timing";
import type { EncodedGif } from "./models/EncodedGif";

// The quality gate (docs/demonstration-rendering.md): a render passes only when every step ran on a found target, no
// frame needed a mask (hidden sensitive values don't count), the GIF stays within its limits and the final frame shows the scenario's stated end state.
export function gateReport(scenario: Scenario, render: RenderResult, gif: EncodedGif, checkedAt: string): GuideGateReport {
  const problems = [
    ...render.problems,
    ...stepProblems(scenario, render),
    ...captureProblems(render),
    ...limitProblems(gif),
    ...endStateProblems(scenario, render),
  ];

  return {
    scenario: scenario.name, passed: problems.length === 0, checkedAt, problems, steps: render.steps, ...gif,
    maskedRegions: render.shots.reduce((sum, shot) => sum + shot.masks, 0),
    hiddenRegions: render.shots.reduce((sum, shot) => sum + shot.hidden, 0),
    endState: endStateOf(scenario, render),
  };
}

function stepProblems(scenario: Scenario, render: RenderResult): string[] {
  const failed = render.steps.filter((step) => !step.ok).map((step) => `Step ${step.index + 1} (${step.action}${step.target ? " " + step.target : ""}): ${step.problem}`);
  const notRun = scenario.steps.length - render.steps.length;

  return notRun > 0 ? [...failed, `${notRun} of ${scenario.steps.length} steps did not run.`] : failed;
}

function captureProblems(render: RenderResult): string[] {
  const masked = render.shots.reduce((sum, shot) => sum + shot.masks, 0);
  const sizes = render.shots.filter((shot) => shot.raster.width !== VIEWPORT.width || shot.raster.height !== VIEWPORT.height)
    .map((shot) => `A screenshot is ${shot.raster.width}×${shot.raster.height}, not the fixed ${VIEWPORT.width}×${VIEWPORT.height} viewport.`);
  const problems = masked > 0 ? [`${masked} region(s) would need a mask (a filled password field or a task mask selector is on screen); run against the demo vault's data.`] : [];

  return [...problems, ...sizes.slice(0, 1)];
}

function limitProblems(gif: EncodedGif): string[] {
  const problems: string[] = [];

  if (gif.frames > MAX_FRAMES) {
    problems.push(`${gif.frames} frames; the limit is ${MAX_FRAMES}.`);
  }

  if (gif.durationMs > MAX_DURATION_MS) {
    problems.push(`${Math.round(gif.durationMs / 1000)} s long; the limit is ${MAX_DURATION_MS / 1000} s.`);
  }

  if (gif.bytes > MAX_GIF_BYTES) {
    problems.push(`${gif.bytes} bytes; the limit is ${MAX_GIF_BYTES}.`);
  }

  return problems;
}

function endStateProblems(scenario: Scenario, render: RenderResult): string[] {
  if (!render.endState) {
    return [];
  }

  const expected = scenario.endState.path;
  const pathProblem = expected && render.endState.path !== expected ? [`The final page is ${render.endState.path ?? "unknown"}, not ${expected}.`] : [];
  const textProblems = render.endState.missingText.map((text) => `The final frame does not show "${text}".`);
  const final = render.shots.find((shot) => shot.moment === "final");
  const blank = final && isBlank(final.raster) ? ["The final frame is blank."] : [];

  return [...pathProblem, ...textProblems, ...blank];
}

function endStateOf(scenario: Scenario, render: RenderResult): GuideGateReport["endState"] {
  const expectedPath = scenario.endState.path ?? null;
  const actualPath = render.endState?.path ?? null;
  const missingText = render.endState?.missingText ?? scenario.endState.visibleText;
  const matched = render.endState !== null && (expectedPath === null || expectedPath === actualPath) && missingText.length === 0;

  return { expectedPath, actualPath, missingText, matched };
}

function isBlank(raster: Raster): boolean {
  const first = raster.data.readUInt32LE(0);

  for (let offset = 4; offset < raster.data.length; offset += 4) {
    if (raster.data.readUInt32LE(offset) !== first) {
      return false;
    }
  }

  return true;
}
