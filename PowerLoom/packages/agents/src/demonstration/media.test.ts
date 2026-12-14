import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ToolDefinition } from "@agenttools/runtime";
import { DEFAULT_GLOBAL_SENSITIVE_TYPES, guideZip } from "@powerloom/core";
import { GuideCapture } from "./capture/GuideCapture";
import { deriveImage } from "./media/derive";
import type { Raster } from "./media/models/Raster";
import { decodePng, encodePng } from "./media/raster";
import { SOLID_BLUR_SHIFT, applySolidBlur } from "./media/regions";

const SECRET = [200, 30, 40, 255];
const SENSITIVE = [30, 200, 60, 255];
const PAGE = [250, 250, 250, 255];
const OWNER = "powerloom-run-9";

// 120×80 page with a "secret" block at 20,20 40×10 (the password field the mask script reports) and a "sensitive" block
// at 70,50 30×10 (what the sensitive script reports once a test sets its box).
function page(): Raster {
  const raster = { width: 120, height: 80, data: Buffer.alloc(120 * 80 * 4) };

  for (let pixel = 0; pixel < 120 * 80; pixel++) {
    const x = pixel % 120;
    const y = Math.floor(pixel / 120);
    const inside = x >= 20 && x < 60 && y >= 20 && y < 30;
    const sensitive = x >= 70 && x < 100 && y >= 50 && y < 60;

    (inside ? SECRET : sensitive ? SENSITIVE : PAGE).forEach((value, channel) => { raster.data[pixel * 4 + channel] = value; });
  }

  return raster;
}

function countColor(raster: Raster, color: number[]): number {
  let count = 0;

  for (let offset = 0; offset < raster.data.length; offset += 4) {
    if (color.every((value, channel) => raster.data[offset + channel] === value))
      count++;
  }

  return count;
}

const SENSITIVE_BOX = [[70, 50, 30, 10]];

// What the page's scripts answer: the mask script's boxes, and the raw answers of the sensitive script (it contains
// markTextNodes) and the name script (it contains its own failure text).
type PageAnswers = { masks: number[][]; sensitive: string; names: string };

function sensitiveAnswer(boxes: number[][]): string {
  return `### Result\n{ "boxes": ${JSON.stringify(boxes)}, "scrollX": 0, "scrollY": 0 }`;
}

function browser(files: Map<string, Buffer>, calls: string[], answers: Partial<PageAnswers> = {}) {
  const pageAnswers = { masks: [[20, 20, 40, 10]], sensitive: sensitiveAnswer([]), names: "### Result\n{ \"runs\": [] }", ...answers };
  const tool = (name: string, handler: (input: any) => Promise<{ text: string; isError?: boolean; images?: { data: string; mimeType: string }[] }>): ToolDefinition<any> => ({ name, description: "", input: {}, handler });
  const tools = [
    tool("browser_open", async () => ({ text: "open" })),
    tool("browser_close", async () => ({ text: "closed" })),
    tool("browser_evaluate", async (input) => {
      if (input.target) {
        return { text: "### Result\n{ \"x\": 40, \"y\": 25 }" };
      }

      if (String(input.function).includes("markTextNodes")) {
        return { text: pageAnswers.sensitive };
      }

      if (String(input.function).includes("Name detection failed")) {
        return { text: pageAnswers.names };
      }

      return { text: `### Result\n{ "boxes": ${JSON.stringify(pageAnswers.masks)}, "scrollX": 0, "scrollY": 0, "page": "https://app.example.test/form" }` };
    }),
    tool("browser_take_screenshot", async (input) => {
      files.set(input.filename, await encodePng(page()));
      return { text: "Saved " + input.filename, images: [{ data: "RAW-SCREENSHOT", mimeType: "image/png" }] };
    }),
    tool("browser_click", async (input) => { calls.push("click " + input.target); return { text: "clicked" }; }),
    tool("browser_type_secret", async () => { calls.push("secret"); return { text: "typed" }; }),
  ];
  const client = { browserImage: async (owner: string, caseName: string, file: string) => owner === OWNER && files.has(file) ? { ok: true, value: { base64: files.get(file)!.toString("base64") } } : { ok: false, message: "not found", denied: false } };

  return { tools, client };
}

async function openCapture(files = new Map<string, Buffer>(), calls: string[] = [], answers: Partial<PageAnswers> = {}) {
  const capture = new GuideCapture();
  const { tools, client } = browser(files, calls, answers);

  capture.bind(OWNER, client as any, []);

  const wrapped = capture.wrap(tools);
  const run = (name: string, input: Record<string, unknown> = {}) => wrapped.find((t) => t.name === name)!.handler(input);

  await run("browser_open", { case: "demo.case" });

  return { capture, run, files, calls };
}

describe("solid and blur regions", () => {
  it("solid removes the source pixels from the exported raster and crop follows redaction", async () => {
    const derived = deriveImage(page(), [{ x: 20, y: 20, width: 40, height: 10, style: "solid" }, { x: 30, y: 22, width: 5, height: 5, style: "solid" }], { x: 10, y: 10, width: 60, height: 40 });

    assert.ok("raster" in derived);
    const exported = await decodePng(await encodePng(derived.raster));
    assert.equal(exported.width, 60);
    assert.equal(countColor(exported, SECRET), 0);
    assert.ok(countColor(exported, PAGE) > 0, "unrelated pixels stay");
  });

  it("refuses out-of-bounds, fractional and empty regions or crops", () => {
    for (const region of [{ x: 100, y: 0, width: 30, height: 5 }, { x: 1.5, y: 0, width: 3, height: 3 }, { x: 0, y: 0, width: 0, height: 3 }]) {
      assert.ok("problem" in deriveImage(page(), [{ ...region, style: "solid" }], null));
    }

    assert.ok("problem" in deriveImage(page(), [], { x: 0, y: 70, width: 20, height: 20 }));
  });

  it("blur changes the region without claiming removal", () => {
    const derived = deriveImage(page(), [{ x: 16, y: 16, width: 48, height: 16, style: "blur" }], null);

    assert.ok("raster" in derived);
    assert.ok(countColor(derived.raster, SECRET) < 40 * 10);
  });
});

describe("solid blur", () => {
  const BOX = { x: 16, y: 16, width: 48, height: 18 };

  function withInsideChanged(): Raster {
    const raster = page();

    for (let y = BOX.y; y < BOX.y + BOX.height; y++) {
      raster.data.fill(y, (y * raster.width + BOX.x) * 4, (y * raster.width + BOX.x + BOX.width) * 4);
    }

    return raster;
  }

  it("leaves no secret colour in the box and fills it with one colour shifted toward grey", () => {
    const raster = page();

    applySolidBlur(raster, BOX);

    const expected = [PAGE[0], PAGE[1], PAGE[2]].map((value) => Math.round(value + (128 - value) * SOLID_BLUR_SHIFT));

    assert.equal(countColor(raster, SECRET), 0);
    assert.equal(countColor(raster, [...expected, 255]), BOX.width * BOX.height);
    assert.ok(expected[0] < PAGE[0]);
  });

  it("is not influenced by any pixel inside the box", () => {
    const original = page();
    const changed = withInsideChanged();

    applySolidBlur(original, BOX);
    applySolidBlur(changed, BOX);

    assert.ok(original.data.equals(changed.data));
  });

  it("gives the same output for the same input", () => {
    const first = page();
    const second = page();

    applySolidBlur(first, BOX);
    applySolidBlur(second, BOX);

    assert.ok(first.data.equals(second.data));
  });

  it("falls back to the solid colour when no pixel lies outside the box", () => {
    const raster = page();

    applySolidBlur(raster, { x: 0, y: 0, width: 120, height: 80 });

    assert.equal(countColor(raster, [32, 32, 32, 255]), 120 * 80);
  });

  it("takes the colour from the visible side when the box touches the image edge", () => {
    const raster = page();

    applySolidBlur(raster, { x: 0, y: 0, width: 30, height: 30 });

    assert.equal(countColor(raster, SECRET), 40 * 10 - 10 * 10);
  });
});

describe("capture boundary", () => {
  it("masks the screenshot before the agent sees it and never passes the raw image through", async () => {
    const { run, capture } = await openCapture();
    const result = await run("browser_take_screenshot", { filename: "01-form.png", scale: "device" });

    assert.equal(result.isError, undefined);
    assert.equal(result.images!.length, 1);
    assert.notEqual(result.images![0].data, "RAW-SCREENSHOT");
    assert.equal(countColor(await decodePng(Buffer.from(result.images![0].data, "base64")), SECRET), 0);
    assert.match(result.text, /01-form\.png/);
    assert.equal(capture.record("demo.case", "01-form.png")!.masks.length, 1);
  });

  it("starts with every default PowerLoom-wide sensitive type, so a capture is never unprotected", () => {
    assert.deepEqual(new GuideCapture().sensitiveTypes, [...DEFAULT_GLOBAL_SENSITIVE_TYPES]);
  });

  it("hides a sensitive value in the screenshot the agent sees and says how many", async () => {
    const { run, capture } = await openCapture(new Map(), [], { sensitive: sensitiveAnswer(SENSITIVE_BOX) });
    const result = await run("browser_take_screenshot", { filename: "01-form.png" });
    const seen = await decodePng(Buffer.from(result.images![0].data, "base64"));

    assert.equal(countColor(seen, SENSITIVE), 0);
    assert.match(result.text, /1 sensitive value\(s\) hidden/);
    assert.equal(capture.record("demo.case", "01-form.png")!.hidden.length, 1);
    assert.equal(capture.record("demo.case", "01-form.png")!.masks.length, 1);
  });

  it("leaves the page alone when nothing on it is sensitive", async () => {
    const { run } = await openCapture();
    const result = await run("browser_take_screenshot", { filename: "01-form.png" });

    assert.ok(countColor(await decodePng(Buffer.from(result.images![0].data, "base64")), SENSITIVE) > 0);
  });

  it("hides the sensitive value again when the capture is read for an import", async () => {
    const { run, capture } = await openCapture(new Map(), [], { sensitive: sensitiveAnswer(SENSITIVE_BOX) });

    await run("browser_take_screenshot", { filename: "01-form.png" });

    const read = await capture.readMasked("demo.case", "01-form.png");

    assert.ok("raster" in read);
    assert.equal(countColor(read.raster, SENSITIVE), 0);
    assert.equal(countColor(read.raster, SECRET), 0);
  });

  it("refuses the capture, and records no file, when sensitive data can't be checked", async () => {
    const failures = ["no object", "### Result\n{ \"error\": \"Sensitive data detection failed: boom\" }"];

    for (const sensitive of failures) {
      const { run, capture, files } = await openCapture(new Map(), [], { sensitive });
      const result = await run("browser_take_screenshot", { filename: "01-form.png" });

      assert.equal(result.isError, true);
      assert.equal(result.images, undefined);
      assert.match(result.text, /sensitive data/);
      assert.match(result.text, /screenshot refused/);
      assert.equal(files.size, 0);
      assert.equal(capture.record("demo.case", "01-form.png"), null);
    }
  });

  it("refuses a screenshot and a frame, with the reason, when the vault's rules couldn't be read", async () => {
    const { run, capture, files } = await openCapture();

    capture.useVaultRules({ problem: "sensitive-rules.json is missing in the root of vault demo" });

    const result = await run("browser_take_screenshot", { filename: "01-form.png" });
    const frame = await capture.captureFrame("render-demo-00.png");

    assert.equal(result.isError, true);
    assert.equal(result.images, undefined);
    assert.match(result.text, /sensitive-rules\.json is missing in the root of vault demo/);
    assert.match(result.text, /screenshot refused/);
    assert.ok("problem" in frame);
    assert.match(frame.problem, /sensitive-rules\.json is missing/);
    assert.equal(files.size, 0);
    assert.equal(capture.record("demo.case", "01-form.png"), null);
  });

  it("captures as before when the vault's rules were read", async () => {
    const { run, capture } = await openCapture();

    capture.useVaultRules({ rules: { patterns: [], labels: [], valueSelectors: [], sectionSelectors: [], wholeSelectors: [] } });

    assert.equal((await run("browser_take_screenshot", { filename: "01-form.png" })).isError, undefined);
  });

  it("re-reads the masked capture and refuses a changed file", async () => {
    const { run, capture, files } = await openCapture();

    await run("browser_take_screenshot", { filename: "01-form.png" });
    const read = await capture.readMasked("demo.case", "01-form.png");
    assert.ok("raster" in read && countColor(read.raster, SECRET) === 0);

    files.set("01-form.png", await encodePng({ ...page(), data: Buffer.alloc(120 * 80 * 4, 7) }));
    assert.ok("problem" in await capture.readMasked("demo.case", "01-form.png"));
    assert.ok("problem" in await capture.readMasked("demo.case", "never-taken.png"));
  });

  it("gives the renderer a masked frame and says how many regions needed a mask", async () => {
    const { capture } = await openCapture();
    const frame = await capture.captureFrame("render-demo-00.png");

    assert.ok("raster" in frame);
    assert.equal(frame.masks, 1);
    assert.equal(frame.hidden, 0);
    assert.equal(countColor(frame.raster, SECRET), 0);
    assert.match(frame.sha256, /^[a-f0-9]{64}$/);
  });

  it("reports hidden sensitive values apart from masks in a renderer frame", async () => {
    const { capture } = await openCapture(new Map(), [], { sensitive: sensitiveAnswer(SENSITIVE_BOX) });
    const frame = await capture.captureFrame("render-demo-00.png");

    assert.ok("raster" in frame);
    assert.equal(frame.masks, 1);
    assert.equal(frame.hidden, 1);
    assert.equal(countColor(frame.raster, SENSITIVE), 0);
  });

  it("lets only a renderer frame skip an empty password field", async () => {
    const { tools, client } = browser(new Map(), []);
    const evaluate = tools.find((tool) => tool.name === "browser_evaluate")!;
    const answer = evaluate.handler;
    const scripts: string[] = [];

    evaluate.handler = async (input) => {
      scripts.push(String(input.function));

      return answer(input);
    };

    const capture = new GuideCapture();

    capture.bind(OWNER, client as any, []);

    const wrapped = capture.wrap(tools);
    const run = (name: string, input: Record<string, unknown> = {}) => wrapped.find((tool) => tool.name === name)!.handler(input);

    await run("browser_open", { case: "demo.case" });
    await run("browser_take_screenshot", { filename: "01-form.png" });
    await capture.captureFrame("render-demo-00.png");

    const maskScripts = scripts.filter((script) => script.includes("skipEmptyPasswords"));

    assert.equal(scripts.length, 6);
    assert.match(maskScripts[0], /const skipEmptyPasswords = false;/);
    assert.match(maskScripts[1], /const skipEmptyPasswords = true;/);
  });

  it("hides the names the page's runs confirm, and only those", async () => {
    const { tools, client } = browser(new Map(), [], { names: "### Result\n{ \"runs\": [\"Hello Mary Smith\", \"Save Plan\"] }" });
    const evaluate = tools.find((tool) => tool.name === "browser_evaluate")!;
    const answer = evaluate.handler;
    const scripts: string[] = [];

    evaluate.handler = async (input) => {
      scripts.push(String(input.function));

      return answer(input);
    };

    const capture = new GuideCapture();

    capture.bind(OWNER, client as any, []);

    const wrapped = capture.wrap(tools);

    await wrapped.find((tool) => tool.name === "browser_open")!.handler({ case: "demo.case" });
    await capture.captureFrame("render-demo-00.png");

    const hiding = scripts.find((script) => script.includes("markTextNodes"))!;

    assert.match(hiding, /Mary\\\\s\+Smith/);
    assert.doesNotMatch(hiding, /Save/);
  });

  it("refuses the capture when the page's names can't be checked", async () => {
    for (const names of ["no object", "### Result\n{ \"error\": \"Name detection failed: boom\" }"]) {
      const { capture } = await openCapture(new Map(), [], { names });
      const frame = await capture.captureFrame("render-demo-00.png");

      assert.ok("problem" in frame);
      assert.match(frame.problem, /names/);
    }
  });

  it("refuses element screenshots, path filenames and an unknown mask location", async () => {
    const { run } = await openCapture();

    assert.equal((await run("browser_take_screenshot", { target: "e3" })).isError, true);
    assert.equal((await run("browser_take_screenshot", { filename: "../x.png" })).isError, true);

    const capture = new GuideCapture();
    const { tools, client } = browser(new Map(), []);
    const broken = tools.map((t) => t.name === "browser_evaluate" ? { ...t, handler: async () => ({ text: "no object" }) } : t);
    capture.bind(OWNER, client as any, []);
    const wrapped = capture.wrap(broken);
    await wrapped.find((t) => t.name === "browser_open")!.handler({ case: "demo" });
    const refused = await wrapped.find((t) => t.name === "browser_take_screenshot")!.handler({});
    assert.equal(refused.isError, true);
    assert.equal(refused.images, undefined);
  });
});

describe("portable GIF packages", () => {
  it("accepts GIF paths in the archive and still refuses other media", () => {
    assert.doesNotThrow(() => guideZip([{ path: "images/save-form.gif", content: Buffer.from("GIF89a") }]));
    assert.throws(() => guideZip([{ path: "images/raw.webm", content: Buffer.from("x") }]));
  });
});
