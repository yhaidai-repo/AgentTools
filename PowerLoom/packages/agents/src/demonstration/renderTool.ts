import { defineTool } from "@agenttools/runtime";
import type { GuideGateReport } from "@powerloom/core";
import { z } from "zod";
import type { Raster } from "./media/models/Raster";
import { encodePng } from "./media/raster";
import type { MediaText } from "./models/MediaText";
import type { NewGuideMedia } from "./models/NewGuideMedia";
import type { ScenarioHost } from "./models/ScenarioHost";
import type { RenderedScenario } from "./scenario/models/RenderedScenario";
import { renderScenario } from "./scenario/renderScenario";
import { scenarioSchema, type Scenario } from "./scenario/scenarioSchema";
import { GIF_WIDTH, VIEWPORT } from "./scenario/timing";
import { validateScenario } from "./scenario/validateScenario";

// render_demonstration_gif (docs/demonstration-rendering.md): the agent writes the scenario, PowerLoom renders it the
// same way every time and the quality gate decides. A passing render saves images/<name>.gif and <name>-result.png,
// approved by the gate; a failing one saves nothing and its report blocks the task until a render of it passes.
export function renderTool(host: ScenarioHost) {
  return defineTool({
    name: "render_demonstration_gif",
    annotations: { readOnly: false },
    description: "Render a demonstration GIF from a scenario: start page, an optional signIn (dev-secrets names, done off camera), up to 20 steps (navigate, click, type, select, press, wait, highlight, caption) with targets by role/name, label or visible text, and the end state the last frame must show. PowerLoom opens its own browser case (close yours first), uses a fixed viewport, theme, cursor motion, click pulse, typing rate and captions, then runs the quality gate. Passing saves images/<name>.gif and images/<name>-result.png; failing saves nothing and returns the reasons: fix the scenario, not the frames.",
    input: { scenario: scenarioSchema, caption: z.string().min(1), alt: z.string().min(1), buildIdentity: z.string().min(1) },
    handler: async (input) => {
      const blocked = host.mediaProblem();

      if (blocked) {
        return error(blocked);
      }

      const request = host.guideRequest!;
      const validated = validateScenario(input.scenario, request.allowedOrigins);

      if ("problems" in validated) {
        return error("Scenario refused:\n- " + validated.problems.join("\n- "));
      }

      const rendered = await renderScenario(validated.scenario, host.capture.browserTools, host.capture, request.startCookies);

      await host.recordGate(rendered.report);

      return rendered.gif ? saveRender(host, validated.scenario, rendered, rendered.gif, input) : failed(rendered);
    },
  });
}

async function saveRender(host: ScenarioHost, scenario: Scenario, rendered: RenderedScenario, gif: Buffer, input: MediaText) {
  const animation = await host.saveMedia(gifMedia(scenario, rendered, input), gif);
  const still = "problem" in animation ? animation : await host.saveMedia(finalFrameMedia(scenario, rendered, input), await encodePng(rendered.lastShot!));

  if ("problem" in still) {
    return error(still.problem);
  }

  const report = rendered.report;

  return {
    text: `Quality gate passed. images/${scenario.name}.gif (${report.width}×${report.height}, ${report.frames} frames, ${(report.durationMs / 1000).toFixed(1)} s, ${report.bytes} bytes) and images/${still.name} are saved and approved; the final frame is attached. Next call write_demonstration: list ${scenario.name}.gif and ${still.name} in the workflow's images (file names, no images/ path), use images/ paths in the Markdown, and cite a browser_snapshot of each page as the source. Take those snapshots first if this run has none.`,
    images: [await png(rendered.lastShot!)],
  };
}

function gifMedia(scenario: Scenario, rendered: RenderedScenario, input: MediaText): NewGuideMedia {
  const shots = rendered.render.shots.map((shot) => shot.sha256);
  const transform = { sourceSha256: shots, captureMasks: 0, hiddenRegions: hiddenIn(rendered.render.shots), regions: [], crop: null, scale: GIF_WIDTH / VIEWPORT.width };

  return { ...renderedFrom(scenario, rendered, input), name: scenario.name + ".gif", mediaType: "image/gif", width: rendered.report.width, height: rendered.report.height, caption: input.caption, transform };
}

function finalFrameMedia(scenario: Scenario, rendered: RenderedScenario, input: MediaText): NewGuideMedia {
  const transform = { sourceSha256: rendered.render.shots.slice(-1).map((shot) => shot.sha256), captureMasks: 0, hiddenRegions: hiddenIn(rendered.render.shots.slice(-1)), regions: [], crop: null, scale: 1 };

  return { ...renderedFrom(scenario, rendered, input), name: scenario.name + "-result.png", mediaType: "image/png", width: VIEWPORT.width, height: VIEWPORT.height, caption: scenario.title, transform };
}

function hiddenIn(shots: { hidden: number }[]): number {
  return shots.reduce((sum, shot) => sum + shot.hidden, 0);
}

function renderedFrom(scenario: Scenario, rendered: RenderedScenario, input: MediaText) {
  return { alt: input.alt, source: "render:" + scenario.name, sourceCase: "render-" + scenario.name, buildIdentity: input.buildIdentity, approved: true, gate: rendered.report };
}

async function failed(rendered: RenderedScenario) {
  return {
    text: `Quality gate failed; nothing was saved and the task stays blocked until a render of ${rendered.report.scenario} passes:\n${problemList(rendered.report)}\nThe last screenshot taken is attached. Fix the scenario (targets, waits, end state) and render again.`,
    images: rendered.lastShot ? [await png(rendered.lastShot)] : [],
    isError: true,
  };
}

function problemList(report: GuideGateReport): string {
  return report.problems.map((problem) => "- " + problem).join("\n");
}

async function png(raster: Raster) {
  return { data: (await encodePng(raster)).toString("base64"), mimeType: "image/png" };
}

const error = (text: string) => ({ text, isError: true });
