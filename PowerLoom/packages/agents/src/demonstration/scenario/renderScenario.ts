import type { ToolDefinition } from "@agenttools/runtime";
import { gateReport } from "../gate/qualityGate";
import { encodeGif } from "../media/gif";
import { composeFrames } from "./composeFrames";
import type { FrameCamera } from "./models/FrameCamera";
import type { RenderedScenario } from "./models/RenderedScenario";
import { ScenarioRenderer } from "./ScenarioRenderer";
import type { Scenario } from "./scenarioSchema";

// One render of a scenario, start to verdict: browser run, frames, GIF, quality gate. A GIF that fails the gate is
// dropped here, so it can never be saved.
export async function renderScenario(scenario: Scenario, tools: ToolDefinition<any>[], camera: FrameCamera, cookies: { name: string; value: string }[]): Promise<RenderedScenario> {
  const render = await new ScenarioRenderer(tools, camera, cookies).render(scenario);
  const frames = render.shots.length > 0 ? composeFrames(render.shots) : [];
  const gif = frames.length > 0 ? encodeGif(frames) : null;
  const first = frames[0]?.raster;
  const encoded = { frames: frames.length, durationMs: frames.reduce((sum, frame) => sum + frame.delayMs, 0), bytes: gif?.length ?? 0, width: first?.width ?? 0, height: first?.height ?? 0 };
  const report = gateReport(scenario, render, encoded, new Date().toISOString());

  return { report, gif: report.passed ? gif : null, lastShot: render.shots.at(-1)?.raster ?? null, render };
}
