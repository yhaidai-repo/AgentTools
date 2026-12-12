import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { encodeGif } from "../media/gif";
import { composeFrames } from "./composeFrames";
import { fakeScenarioBrowser, solid } from "./fakeScenarioBrowser";
import type { Raster } from "../media/models/Raster";
import type { RenderedShot } from "./models/RenderedShot";
import { ScenarioRenderer } from "./ScenarioRenderer";
import { scenarioSchema } from "./scenarioSchema";
import { planScenario } from "./framePlan";
import { GIF_WIDTH, MAX_FRAMES, VIEWPORT } from "./timing";

const scenario = scenarioSchema.parse({
  name: "save-hosts",
  title: "Save the package hosts",
  startUrl: "https://app.example.test/settings",
  steps: [
    { action: "type", target: { label: "Package hosts" }, text: "packages.example.test", caption: "List the hosts" },
    { action: "click", target: { role: "button", name: "Save" } },
    { action: "wait", text: "Saved." },
  ],
  endState: { path: "/settings", visibleText: ["Saved."] },
});

const signedInScenario = scenarioSchema.parse({
  ...scenario,
  signIn: {
    url: "https://app.example.test/login",
    fields: [{ target: { label: "Email" }, valueName: "app-dev-user" }, { target: { label: "Password" }, valueName: "app-dev-password" }],
    signedInText: "Signed in as",
  },
});

const fakeBrowser = fakeScenarioBrowser;
const GRAPHIC_CONTROL = Buffer.from([0x21, 0xf9, 0x04]);
const IMAGE_DESCRIPTOR_SIZE = 10;

// Each frame's transparency flag and its colour table, read from the GIF's blocks; the first frame's table is global.
function framesOf(gif: Buffer): { transparent: boolean; palette: string }[] {
  const frames: { transparent: boolean; palette: string }[] = [];

  for (let at = gif.indexOf(GRAPHIC_CONTROL); at >= 0; at = gif.indexOf(GRAPHIC_CONTROL, at + 1)) {
    frames.push({ transparent: (gif[at + 3] & 1) === 1, palette: localPaletteAfter(gif, at + 8) });
  }

  return frames;
}

function localPaletteAfter(gif: Buffer, descriptor: number): string {
  const packed = gif[descriptor + 9];

  if ((packed & 0x80) === 0) {
    return "";
  }

  const start = descriptor + IMAGE_DESCRIPTOR_SIZE;

  return gif.subarray(start, start + 3 * (2 << (packed & 7))).toString("hex");
}

async function* streamed<T>(items: T[]): AsyncGenerator<T> {
  yield* items;
}

async function collected<T>(items: AsyncIterable<T>): Promise<T[]> {
  const all: T[] = [];

  for await (const item of items) {
    all.push(item);
  }

  return all;
}

async function encoded(frames: { raster: Raster; delayMs: number }[]): Promise<Buffer> {
  const encoding = await encodeGif(streamed(frames), MAX_FRAMES);

  return encoding.gif!;
}

function withPixel(raster: Raster, pixel: number): Raster {
  const changed = { ...raster, data: Buffer.from(raster.data) };

  changed.data.fill(255, pixel * 4, pixel * 4 + 4);

  return changed;
}

describe("scenario renderer", () => {
  it("runs the fixed setup, then every step through the browser tools with role and label selectors", async () => {
    const browser = fakeBrowser();
    const result = await new ScenarioRenderer(browser.tools, browser.camera, [{ name: "powerloom_vault", value: "demo" }]).render(scenario);
    const names = browser.calls.map((call) => call.name);
    const typed = browser.calls.filter((call) => call.name === "browser_type").map((call) => call.input.text);

    assert.deepEqual(result.problems, []);
    assert.ok(result.steps.every((step) => step.ok));
    assert.deepEqual(names.slice(0, 5), ["browser_open", "browser_navigate", "browser_emulate_media", "browser_evaluate", "browser_navigate"]);
    assert.ok(!names.includes("browser_resize"));
    assert.match(browser.calls[3].input.function, /powerloom_vault=demo/);
    assert.equal(names.at(-1), "browser_close");
    assert.equal(typed.at(-1), "packages.example.test");
    assert.ok(typed.every((text, index) => index === 0 || text.startsWith(typed[index - 1])));
    assert.ok(browser.calls.some((call) => call.name === "browser_click" && call.input.target === "internal:role=button[name=\"Save\"i]"));
    assert.ok(browser.calls.some((call) => call.name === "browser_wait_for" && call.input.text === "Saved."));
    assert.deepEqual(result.endState, { path: "/settings", missingText: [] });
  });

  it("signs in with the named secrets before the first frame, then opens the start page", async () => {
    const browser = fakeBrowser();
    const signedInAtEachFrame: boolean[] = [];
    const camera = {
      captureFrame: (file: string) => {
        signedInAtEachFrame.push(browser.calls.some((call) => call.name === "browser_wait_for" && call.input.text === "Signed in as"));

        return browser.camera.captureFrame(file);
      },
    };

    const result = await new ScenarioRenderer(browser.tools, camera, []).render(signedInScenario);
    const secrets = browser.calls.filter((call) => call.name === "browser_type_secret").map((call) => call.input);
    const navigated = browser.calls.filter((call) => call.name === "browser_navigate").map((call) => call.input.url);

    assert.deepEqual(result.problems, []);
    assert.deepEqual(secrets.map((input) => [input.target, input.valueName, input.submit]), [["internal:label=\"Email\"i", "app-dev-user", false], ["internal:label=\"Password\"i", "app-dev-password", true]]);
    assert.deepEqual(navigated, ["https://app.example.test/", "https://app.example.test/login", "https://app.example.test/settings"]);
    assert.ok(signedInAtEachFrame.length > 0);
    assert.ok(signedInAtEachFrame.every(Boolean));
  });

  it("stops without a frame when the sign-in fails, saying where and why", async () => {
    const browser = fakeBrowser({ failing: "browser_type_secret" });
    const result = await new ScenarioRenderer(browser.tools, browser.camera, []).render(signedInScenario);

    assert.equal(result.shots.length, 0);
    assert.deepEqual(result.problems, ["Sign-in failed at field labelled \"Email\": Error: DevHub isn't running"]);
    assert.equal(browser.calls.filter((call) => call.name === "browser_type_secret").length, 1);
    assert.equal(browser.calls.at(-1)?.name, "browser_close");
  });

  it("waits out a sign-in slower than the browser's action limit", async () => {
    const browser = fakeBrowser({ slowSignIn: 2 });
    const result = await new ScenarioRenderer(browser.tools, browser.camera, []).render(signedInScenario);

    assert.deepEqual(result.problems, []);
    assert.ok(result.shots.length > 0);
    assert.equal(browser.calls.filter((call) => call.input.text === "Signed in as").length, 3);
  });

  it("gives up without a frame when a slow sign-in never arrives", async () => {
    const browser = fakeBrowser({ slowSignIn: 99 });
    const result = await new ScenarioRenderer(browser.tools, browser.camera, []).render(signedInScenario);

    assert.equal(result.shots.length, 0);
    assert.match(result.problems[0], /^Sign-in did not reach/);
    assert.equal(browser.calls.filter((call) => call.input.text === "Signed in as").length, 6);
  });

  it("takes exactly the screenshots of the frame plan, with the planned frames on each", async () => {
    const browser = fakeBrowser();
    const result = await new ScenarioRenderer(browser.tools, browser.camera, []).render(scenario);
    const plan = planScenario(scenario, [{ x: 140, y: 60 }, { x: 140, y: 60 }, null]);

    assert.deepEqual(result.shots.map(({ step, moment, frames }) => ({ step, moment, frames })), plan);
  });

  it("waits out a page slower than the browser's action limit before going on", async () => {
    const browser = fakeBrowser({ slowWaitFor: { text: "Saved.", times: 2 } });
    const result = await new ScenarioRenderer(browser.tools, browser.camera, []).render(scenario);

    assert.ok(result.steps.every((step) => step.ok));
    assert.equal(browser.calls.filter((call) => call.input.text === "Saved.").length, 3);
  });

  it("fails the wait step when its text never comes", async () => {
    const browser = fakeBrowser({ slowWaitFor: { text: "Saved.", times: 99 } });
    const result = await new ScenarioRenderer(browser.tools, browser.camera, []).render(scenario);
    const waited = result.steps.find((step) => step.problem?.includes("Timeout"));

    assert.ok(waited);
    assert.equal(browser.calls.filter((call) => call.input.text === "Saved.").length, 6);
  });

  it("waits for the page when a click times out on a slow page load", async () => {
    const browser = fakeBrowser({ slowClick: "internal:role=button[name=\"Save\"i]", loadingPolls: 2 });
    const result = await new ScenarioRenderer(browser.tools, browser.camera, []).render(scenario);
    const polls = browser.calls.filter((call) => call.name === "browser_evaluate" && String(call.input.function).includes("readyState"));

    assert.ok(result.steps.every((step) => step.ok));
    assert.equal(polls.length, 3);
  });

  it("waits out a sign-in redirect whose page can't be verified yet", async () => {
    const browser = fakeBrowser({ unverifiedSignIn: 2 });
    const result = await new ScenarioRenderer(browser.tools, browser.camera, []).render(signedInScenario);

    assert.deepEqual(result.problems, []);
    assert.equal(browser.calls.filter((call) => call.input.text === "Signed in as").length, 3);
  });

  it("stops at a target it cannot find, runs nothing after it and still closes the case", async () => {
    const browser = fakeBrowser({ missing: "internal:role=button[name=\"Save\"i]" });
    const result = await new ScenarioRenderer(browser.tools, browser.camera, []).render(scenario);

    assert.equal(result.steps.length, 2);
    assert.equal(result.steps[1].ok, false);
    assert.match(result.steps[1].problem!, /Target not found: button "Save"/);
    assert.equal(browser.calls.some((call) => call.name === "browser_wait_for" && call.input.text === "Saved."), false);
    assert.equal(result.endState, null);
    assert.equal(browser.calls.at(-1)!.name, "browser_close");
  });

  it("types into the field after a label that isn't linked to it", async () => {
    const browser = fakeBrowser({ missing: "internal:label=\"Package hosts\"i", unlinkedLabel: true });
    const result = await new ScenarioRenderer(browser.tools, browser.camera, []).render(scenario);
    const typedInto = browser.calls.filter((call) => call.name === "browser_type").map((call) => call.input.target);

    assert.equal(result.steps[0].ok, true);
    assert.ok(typedInto.length > 0);
    assert.ok(typedInto.every((target) => target === "[data-powerloom-field=\"target\"]"));
  });

  it("stops at a label with no single field after it, saying so", async () => {
    const browser = fakeBrowser({ missing: "internal:label=\"Package hosts\"i" });
    const result = await new ScenarioRenderer(browser.tools, browser.camera, []).render(scenario);

    assert.match(result.steps[0].problem!, /Target not found: field labelled "Package hosts" \(0 usable fields follow a label\)/);
    assert.equal(browser.calls.some((call) => call.name === "browser_type"), false);
  });

  it("fills a date field with its whole value at once", async () => {
    const browser = fakeBrowser({ dateField: "internal:label=\"Package hosts\"i" });
    const result = await new ScenarioRenderer(browser.tools, browser.camera, []).render(scenario);
    const typed = browser.calls.filter((call) => call.name === "browser_type").map((call) => call.input.text);

    assert.equal(result.steps[0].ok, true);
    assert.deepEqual(typed, ["packages.example.test"]);
  });

  it("never types into a password field", async () => {
    const browser = fakeBrowser({ password: "internal:label=\"Package hosts\"i" });
    const result = await new ScenarioRenderer(browser.tools, browser.camera, []).render(scenario);

    assert.match(result.steps[0].problem!, /password field/);
    assert.equal(browser.calls.some((call) => call.name === "browser_type"), false);
  });
});

describe("GIF frames", () => {
  function shot(value: number, frames: RenderedShot["frames"]): RenderedShot {
    return { step: 0, moment: "before", frames, raster: solid(VIEWPORT.width, VIEWPORT.height, value), width: VIEWPORT.width, height: VIEWPORT.height, masks: 0, hidden: 0, sha256: "0".repeat(64) };
  }

  it("scales to the GIF width, draws the cursor where planned and merges repeated frames", async () => {
    const plan = [
      { cursor: { x: 640, y: 400 }, pulse: null, delayMs: 900 },
      { cursor: { x: 640, y: 400 }, pulse: null, delayMs: 40 },
      { cursor: { x: 700, y: 420 }, pulse: null, delayMs: 40 },
    ];
    const frames = await collected(composeFrames([shot(200, plan)]));
    const encoding = await encodeGif(composeFrames([shot(200, plan)]), MAX_FRAMES);
    const tip = (frames[0].raster.data.readUInt32LE(((400 * 0.75) * GIF_WIDTH + 640 * 0.75) * 4));

    assert.equal(frames.length, 3);
    assert.equal(encoding.frames, 2);
    assert.equal(encoding.durationMs, 980);
    assert.equal(frames[0].raster.width, GIF_WIDTH);
    assert.equal(encoding.width, GIF_WIDTH);
    assert.notEqual(tip, frames[0].raster.data.readUInt32LE(0), "the cursor's tip is drawn at the scaled point");
  });

  it("redraws the whole frame on a new page, so the old page leaves no ghost", async () => {
    const page = solid(20, 20, 40);
    const frames = [page, withPixel(page, 5), solid(20, 20, 200)].map((raster) => ({ raster, delayMs: 100 }));

    assert.deepEqual(framesOf(await encoded(frames)).map((frame) => frame.transparent), [false, true, false]);
  });

  it("draws small changes in one palette, so a cursor leaves no trail", async () => {
    const page = solid(20, 20, 40);
    const frames = [page, withPixel(page, 5), withPixel(page, 6), withPixel(page, 7)].map((raster) => ({ raster, delayMs: 100 }));
    const [, first, second, third] = framesOf(await encoded(frames));

    assert.ok(first.palette.length > 0);
    assert.equal(second.palette, first.palette);
    assert.equal(third.palette, first.palette);
  });

  it("encodes only the changed pixels after the first frame", async () => {
    const busy = shot(0, Array.from({ length: 10 }, (_, index) => ({ cursor: { x: 100 + index * 40, y: 300 }, pulse: null, delayMs: 40 })));

    busy.raster!.data.forEach((_, offset) => { busy.raster!.data[offset] = offset % 4 === 3 ? 255 : (offset * 7919) % 251; });

    const glide = await collected(composeFrames([busy]));
    const single = await encoded(glide.slice(0, 1));
    const animated = await encoded(glide);

    assert.equal(animated.subarray(0, 6).toString("latin1"), "GIF89a");
    assert.ok(animated.length < single.length * 3, `${animated.length} bytes for 10 frames vs ${single.length} for one`);
  });

  it("merges repeats while streaming, across screenshots, and adds their delays", async () => {
    const page = solid(20, 20, 40);
    const encoding = await encodeGif(streamed([page, page, withPixel(page, 5), withPixel(page, 5), withPixel(page, 5)].map((raster) => ({ raster, delayMs: 100 }))), MAX_FRAMES);

    assert.equal(encoding.frames, 2);
    assert.equal(encoding.durationMs, 500);
    assert.deepEqual([encoding.width, encoding.height], [20, 20]);
    assert.equal(framesOf(encoding.gif!).length, 2);
  });

  it("stops without a GIF once the merged frames pass the limit", async () => {
    let read = 0;
    const page = solid(20, 20, 40);

    async function* endless(): AsyncGenerator<{ raster: Raster; delayMs: number }> {
      for (let pixel = 0; pixel < 50; pixel++) {
        read++;

        yield { raster: withPixel(page, pixel), delayMs: 40 };
      }
    }

    const encoding = await encodeGif(endless(), 5);

    assert.equal(encoding.gif, null);
    assert.equal(encoding.frames, 6);
    assert.equal(read, 6);
  });

  it("releases each full screenshot once scaled, except the last", async () => {
    const shots = [shot(10, [{ cursor: null, pulse: null, delayMs: 40 }]), shot(20, [{ cursor: null, pulse: null, delayMs: 40 }])];

    await collected(composeFrames(shots));

    assert.equal(shots[0].raster, null);
    assert.notEqual(shots[1].raster, null);
  });
});
