import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Raster } from "../media/models/Raster";
import type { RenderedShot } from "../scenario/models/RenderedShot";
import type { RenderResult } from "../scenario/models/RenderResult";
import { scenarioSchema } from "../scenario/scenarioSchema";
import { MAX_DURATION_MS, MAX_FRAMES, MAX_GIF_BYTES, VIEWPORT } from "../scenario/timing";
import { gateReport } from "./qualityGate";

const scenario = scenarioSchema.parse({
  name: "save-hosts",
  title: "Save",
  startUrl: "https://app.example.test/settings",
  steps: [
    { action: "click", target: { role: "button", name: "Save" } },
    { action: "wait", text: "Saved." },
  ],
  endState: { path: "/settings", visibleText: ["Saved."] },
});
const GIF = { frames: 30, durationMs: 6000, bytes: 200_000, width: 960, height: 600 };

function raster(varied = true, width = VIEWPORT.width, height = VIEWPORT.height): Raster {
  const data = Buffer.alloc(width * height * 4, 255);

  if (varied) {
    data.fill(0, 0, 4);
  }

  return { width, height, data };
}

function shot(moment: RenderedShot["moment"], overrides: Partial<RenderedShot> = {}): RenderedShot {
  return { step: moment === "final" ? null : 0, moment, frames: [], raster: raster(), width: VIEWPORT.width, height: VIEWPORT.height, masks: 0, hidden: 0, sha256: "a".repeat(64), ...overrides };
}

function render(overrides: Partial<RenderResult> = {}): RenderResult {
  return {
    shots: [shot("before"), shot("final")],
    steps: [
      { index: 0, action: "click", target: "button \"Save\"", ok: true, problem: null },
      { index: 1, action: "wait", target: null, ok: true, problem: null },
    ],
    endState: { path: "/settings", missingText: [] },
    problems: [],
    ...overrides,
  };
}

describe("quality gate", () => {
  it("passes a clean render and keeps its numbers in the report", () => {
    const report = gateReport(scenario, render(), GIF, "2026-10-30T10:00:00.000Z");

    assert.equal(report.passed, true, report.problems.join("; "));
    assert.deepEqual(report.problems, []);
    assert.equal(report.frames, 30);
    assert.equal(report.maskedRegions, 0);
    assert.deepEqual(report.endState, { expectedPath: "/settings", actualPath: "/settings", missingText: [], matched: true });
  });

  it("fails when a target is not found, and counts the steps that never ran", () => {
    const failed = render({ steps: [{ index: 0, action: "click", target: "button \"Save\"", ok: false, problem: "Target not found: button \"Save\"" }], endState: null, shots: [] });
    const report = gateReport(scenario, failed, { ...GIF, frames: 0, bytes: 0 }, "2026-10-30T10:00:00.000Z");

    assert.equal(report.passed, false);
    assert.match(report.problems[0], /Step 1 \(click button "Save"\): Target not found/);
    assert.match(report.problems[1], /1 of 2 steps did not run/);
    assert.equal(report.endState.matched, false);
  });

  it("fails when any frame needed a mask or left the fixed viewport", () => {
    const masked = gateReport(scenario, render({ shots: [shot("before", { masks: 2 }), shot("final")] }), GIF, "now");
    const resized = gateReport(scenario, render({ shots: [shot("before", { raster: raster(true, 800, 600), width: 800, height: 600 }), shot("final")] }), GIF, "now");

    assert.match(masked.problems.join(" "), /2 region\(s\) would need a mask/);
    assert.equal(masked.maskedRegions, 2);
    assert.match(resized.problems.join(" "), /800×600, not the fixed 1280×800/);
  });

  it("passes with hidden sensitive values, reports them apart from masks, and still fails on masks", () => {
    const hiddenOnly = gateReport(scenario, render({ shots: [shot("before", { hidden: 3 }), shot("final", { hidden: 1 })] }), GIF, "now");
    const both = gateReport(scenario, render({ shots: [shot("before", { hidden: 3, masks: 1 }), shot("final")] }), GIF, "now");

    assert.equal(hiddenOnly.passed, true);
    assert.equal(hiddenOnly.hiddenRegions, 4);
    assert.equal(hiddenOnly.maskedRegions, 0);
    assert.equal(both.passed, false);
    assert.equal(both.hiddenRegions, 3);
    assert.match(both.problems.join(" "), /1 region\(s\) would need a mask/);
  });

  it("fails past the frame, duration and size limits", () => {
    const report = gateReport(scenario, render(), { ...GIF, frames: MAX_FRAMES + 1, durationMs: MAX_DURATION_MS + 1000, bytes: MAX_GIF_BYTES + 1 }, "now");

    assert.equal(report.problems.length, 3);
  });

  it("fails when the final frame is not the stated end state, or is blank", () => {
    const elsewhere = gateReport(scenario, render({ endState: { path: "/", missingText: ["Saved."] } }), GIF, "now");
    const blank = gateReport(scenario, render({ shots: [shot("before"), shot("final", { raster: raster(false) })] }), GIF, "now");

    assert.match(elsewhere.problems.join(" "), /final page is \/, not \/settings/);
    assert.match(elsewhere.problems.join(" "), /does not show "Saved\."/);
    assert.equal(elsewhere.endState.matched, false);
    assert.deepEqual(blank.problems, ["The final frame is blank."]);
  });

  it("reports a setup failure without inventing step outcomes", () => {
    const report = gateReport(scenario, render({ problems: ["Setup failed at browser_resize: refused"], steps: [], shots: [], endState: null }), { ...GIF, frames: 0 }, "now");

    assert.equal(report.passed, false);
    assert.deepEqual(report.problems, ["Setup failed at browser_resize: refused", "2 of 2 steps did not run."]);
  });
});
