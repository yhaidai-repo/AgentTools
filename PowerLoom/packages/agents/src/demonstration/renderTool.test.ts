import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { guideRequestSchema, type GuideGateReport } from "@powerloom/core";
import type { NewGuideMedia } from "./models/NewGuideMedia";
import { renderTool } from "./renderTool";
import { fakeScenarioBrowser, solid } from "./scenario/fakeScenarioBrowser";
import { VIEWPORT } from "./scenario/timing";

const request = guideRequestSchema.parse({ mode: "remote-url", url: "https://app.example.test/settings", allowedOrigins: ["https://app.example.test"], audience: "Admins", environment: "demo vault", permittedActions: "save settings", data: "seeded demo vault", owner: "Docs", startCookies: [{ name: "app_dataset", value: "demo" }] });
const input = {
  scenario: {
    name: "save-hosts",
    title: "Save the package hosts",
    startUrl: "https://app.example.test/settings",
    steps: [{ action: "click", target: { role: "button", name: "Save" }, caption: "Save" }],
    endState: { path: "/settings", visibleText: ["Saved."] },
  },
  caption: "Saving the package hosts", alt: "The Save button is clicked and Saved. appears", buildIdentity: "unknown",
};

function page(shot: number) {
  const raster = solid(VIEWPORT.width, VIEWPORT.height, 240);

  raster.data.fill(shot * 20, 0, 4000);

  return raster;
}

function host(options: Parameters<typeof fakeScenarioBrowser>[0] = {}) {
  const browser = fakeScenarioBrowser({ frame: page, ...options });
  const saved: NewGuideMedia[] = [];
  const gates: GuideGateReport[] = [];
  const target = {
    capture: { browserTools: browser.tools, captureFrame: browser.camera.captureFrame },
    guideRequest: request,
    mediaProblem: () => null,
    saveMedia: async (media: NewGuideMedia, content: Buffer) => {
      saved.push(media);

      return { ...media, id: media.name, sha256: "0".repeat(64), bytes: content.length, sourceOwner: "run", inspectedAt: "now" };
    },
    approveMedia: async () => ({ problem: "not used" }),
    recordGate: async (report: GuideGateReport) => { gates.push(report); },
  };

  return { target, saved, gates, browser };
}

describe("render_demonstration_gif", () => {
  it("saves the GIF and its final frame, approved by a passing gate, with the gate report", async () => {
    const { target, saved, gates, browser } = host();
    const result = await renderTool(target as any).handler(input as any);

    assert.equal(result.isError, undefined, result.text);
    assert.equal(gates[0].passed, true, gates[0].problems.join("; "));
    assert.deepEqual(saved.map((media) => media.name), ["save-hosts.gif", "save-hosts-result.png"]);
    assert.ok(saved.every((media) => media.approved && media.gate?.passed));
    assert.match(browser.calls.find((call) => call.name === "browser_evaluate")!.input.function, /app_dataset=demo/);
  });

  it("saves nothing when the final frame does not show the stated end state, and returns the reasons", async () => {
    const { target, saved, gates } = host({ missingText: ["Saved."] });
    const result = await renderTool(target as any).handler(input as any);

    assert.equal(result.isError, true);
    assert.match(result.text, /does not show "Saved\."/);
    assert.deepEqual(saved, []);
    assert.equal(gates[0].passed, false);
  });

  it("saves nothing when a frame would need a mask", async () => {
    const { target, saved } = host({ masks: 1 });
    const result = await renderTool(target as any).handler(input as any);

    assert.equal(result.isError, true);
    assert.match(result.text, /would need a mask/);
    assert.deepEqual(saved, []);
  });

  it("refuses a scenario outside the allowed origins before opening a browser", async () => {
    const { target, browser, gates } = host();
    const result = await renderTool(target as any).handler({ ...input, scenario: { ...input.scenario, startUrl: "https://elsewhere.example.test/" } } as any);

    assert.equal(result.isError, true);
    assert.match(result.text, /Scenario refused/);
    assert.deepEqual(browser.calls, []);
    assert.deepEqual(gates, []);
  });
});
