import type { ToolDefinition } from "@agenttools/runtime";
import { gateReport } from "../gate/qualityGate";
import type { EncodedGif } from "../gate/models/EncodedGif";
import { encodeGif } from "../media/gif";
import type { GifEncoding } from "../media/models/GifEncoding";
import { composeFrames } from "./composeFrames";
import type { FrameCamera } from "./models/FrameCamera";
import type { RenderedScenario } from "./models/RenderedScenario";
import type { RenderResult } from "./models/RenderResult";
import { ScenarioRenderer } from "./ScenarioRenderer";
import type { Scenario } from "./scenarioSchema";
import { MAX_FRAMES } from "./timing";

const NO_ENCODING: GifEncoding = { gif: null, frames: 0, durationMs: 0, width: 0, height: 0 };

// One render of a scenario, start to verdict: browser run, frames, GIF, quality gate. A GIF that fails the gate is
// dropped here, so it can never be saved.
export async function renderScenario(scenario: Scenario, tools: ToolDefinition<any>[], camera: FrameCamera, cookies: { name: string; value: string }[]): Promise<RenderedScenario> {
  const render = await new ScenarioRenderer(tools, camera, cookies).render(scenario);
  const encoding = await encodedGif(render);
  const report = gateReport(scenario, render, encodedOf(encoding), new Date().toISOString());

  return { report, gif: report.passed ? encoding.gif : null, lastShot: render.shots.at(-1)?.raster ?? null, render };
}

function encodedGif(render: RenderResult): Promise<GifEncoding> {
  return render.shots.length > 0 ? encodeGif(composeFrames(render.shots), MAX_FRAMES) : Promise.resolve(NO_ENCODING);
}

function encodedOf(encoding: GifEncoding): EncodedGif {
  return { frames: encoding.frames, durationMs: encoding.durationMs, bytes: encoding.gif?.length ?? 0, width: encoding.width, height: encoding.height };
}
