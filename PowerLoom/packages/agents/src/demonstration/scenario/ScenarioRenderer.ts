import type { ToolDefinition } from "@agenttools/runtime";
import type { GuideGateStep } from "@powerloom/core";
import { beforeStepFrames, cursorAfter, finalFrame, typingChunks, typingFrame } from "./framePlan";
import type { FoundTarget } from "./models/FoundTarget";
import type { FrameCamera } from "./models/FrameCamera";
import type { PlannedShot } from "./models/PlannedShot";
import type { Point } from "./models/Point";
import type { RenderResult } from "./models/RenderResult";
import { CLEAR_OVERLAYS_SCRIPT, FIELD_BESIDE_LABEL, HIGHLIGHT_SCRIPT, PAGE_STATE_SCRIPT, TARGET_SCRIPT, captionScript, cookiesScript, endStateScript, fieldBesideLabelScript } from "./rendererScripts";
import { ScenarioBrowser } from "./ScenarioBrowser";
import type { Scenario, ScenarioSignIn, ScenarioStep, ScenarioTarget } from "./scenarioSchema";
import { describeTarget, selectorOf, targetOf } from "./targets";
import { COLOR_SCHEME, CURSOR_START, SETTLE_MS, VIEWPORT } from "./timing";

type Located = FoundTarget | { problem: string };
type ToolTarget = { target: string; element: string };
type TargetBox = { box: Record<string, unknown>; selector: string } | { problem: string };
type TypeStep = Extract<ScenarioStep, { action: "type" }>;
type SignInField = ScenarioSignIn["fields"][number];

// A login or a page reload can outlast the browser's 5 s action limit without failing (PVS Billing Plans takes about 20 s
// after Save): the awaited text decides, not the timeout, so a text wait is retried up to about 30 s. While a redirect is
// under way the page's origin can't be read yet, which the browser tools report as "could not be verified".
const SLOW_ACTION = /Timeout \d+ms exceeded/;
const PAGE_IN_FLIGHT = /Timeout \d+ms exceeded|could not be verified/;
const TEXT_WAITS = 6;
// A click, choice or key that starts a slow page load times out although it worked: the page that loads decides.
const LOADING_ACTIONS: ScenarioStep["action"][] = ["click", "select", "press"];
const PAGE_WAITS = 15;
const PAGE_POLL_SECONDS = 2;

// Runs a scenario in a fresh browser case the same way every time (docs/demonstration-rendering.md): fixed setup, then
// per step locate the target, screenshot with the caption, plan the cursor frames on it, act, settle. It stops at the
// first failed step; the quality gate turns the result into a verdict.
export class ScenarioRenderer {
  private readonly browser: ScenarioBrowser;

  constructor(tools: ToolDefinition<any>[], private readonly camera: FrameCamera, private readonly cookies: { name: string; value: string }[]) {
    this.browser = new ScenarioBrowser(tools);
  }

  async render(scenario: Scenario): Promise<RenderResult> {
    const result: RenderResult = { shots: [], steps: [], endState: null, problems: [] };
    const opened = await this.browser.run("browser_open", { case: "render-" + scenario.name });

    if (opened) {
      result.problems.push(`Could not open a browser case: ${opened}`);

      return result;
    }

    try {
      await this.perform(scenario, result);
    } finally {
      await this.browser.run("browser_close", {});
    }

    return result;
  }

  private async perform(scenario: Scenario, result: RenderResult): Promise<void> {
    const setup = await this.setUp(scenario);

    if (setup) {
      result.problems.push(setup);

      return;
    }

    let cursor = CURSOR_START;

    for (let index = 0; index < scenario.steps.length && isClean(result); index++) {
      cursor = await this.runStep(scenario, index, cursor, result);
    }

    if (isClean(result)) {
      await this.finish(scenario, cursor, result);
    }
  }

  // The page must be on an allowed origin before the policy lets media or cookies through.
  private async setUp(scenario: Scenario): Promise<string | null> {
    const calls: [string, Record<string, unknown>][] = [
      ["browser_navigate", { url: new URL(scenario.startUrl).origin + "/" }],
      ["browser_emulate_media", { colorScheme: COLOR_SCHEME, reducedMotion: "reduce" }],
    ];

    for (const [name, input] of calls) {
      const problem = await this.browser.run(name, input);

      if (problem) {
        return `Setup failed at ${name}: ${problem}`;
      }
    }

    return await this.setCookies() ?? await this.signIn(scenario) ?? await this.navigate(scenario.startUrl);
  }

  // Off camera: no screenshot is taken until the start page opens, and the values stay with DevHub and the browser service.
  private async signIn({ signIn, startUrl }: Scenario): Promise<string | null> {
    if (!signIn) {
      return null;
    }

    return await this.navigate(signIn.url ?? startUrl) ?? await this.fillSignIn(signIn.fields) ?? await this.waitForSignedIn(signIn.signedInText);
  }

  private async fillSignIn(fields: SignInField[]): Promise<string | null> {
    let problem: string | null = null;

    for (let index = 0; index < fields.length && !problem; index++) {
      problem = await this.fillSecret(fields[index], index === fields.length - 1);
    }

    return problem;
  }

  private async fillSecret(field: SignInField, submit: boolean): Promise<string | null> {
    const problem = await this.browser.run("browser_type_secret", { ...toolTarget(field.target), valueName: field.valueName, submit });

    if (!problem || (submit && SLOW_ACTION.test(problem))) {
      return null;
    }

    return `Sign-in failed at ${describeTarget(field.target)}: ${problem}`;
  }

  private async waitForSignedIn(text: string): Promise<string | null> {
    const problem = await this.waitForText(text);

    return problem ? `Sign-in did not reach "${text}": ${problem}` : null;
  }

  private async waitForText(text: string): Promise<string | null> {
    let problem = await this.browser.run("browser_wait_for", { text });

    for (let wait = 1; wait < TEXT_WAITS && problem && PAGE_IN_FLIGHT.test(problem); wait++) {
      problem = await this.browser.run("browser_wait_for", { text });
    }

    return problem;
  }

  private async waitForPage(): Promise<string | null> {
    let state = await this.pageState();

    for (let wait = 1; wait < PAGE_WAITS && state !== "complete"; wait++) {
      await this.browser.run("browser_wait_for", { time: PAGE_POLL_SECONDS });
      state = await this.pageState();
    }

    return state === "complete" ? null : `The page didn't finish loading (${state})`;
  }

  private async pageState(): Promise<string> {
    const page = await this.browser.evaluate(PAGE_STATE_SCRIPT);

    return "problem" in page ? String(page.problem) : String(page.state);
  }

  private async setCookies(): Promise<string | null> {
    if (this.cookies.length === 0) {
      return null;
    }

    const set = await this.browser.evaluate(cookiesScript(this.cookies));

    return "problem" in set ? `Setup failed setting the start cookies: ${set.problem}` : null;
  }

  private async navigate(url: string): Promise<string | null> {
    const problem = await this.browser.run("browser_navigate", { url });

    return problem ? `Setup failed opening ${url}: ${problem}` : this.settle();
  }

  private async runStep(scenario: Scenario, index: number, cursor: Point, result: RenderResult): Promise<Point> {
    const step = scenario.steps[index];
    const target = targetOf(step);
    const located = target ? await this.locate(step, target) : null;

    if (located && "problem" in located) {
      result.steps.push(stepOutcome(index, step, located.problem));

      return cursor;
    }

    const to = located?.point ?? null;
    const shown = await this.showBefore(scenario, index, beforeStepFrames(step, cursor, to, index === 0), result, located);
    const problem = shown ?? await this.act(scenario, index, to ?? cursor, result, located);

    result.steps.push(stepOutcome(index, step, problem));

    return cursorAfter(cursor, to);
  }

  private async locate(step: ScenarioStep, target: ScenarioTarget): Promise<Located> {
    const element = describeTarget(target);
    const first = await this.findTarget(selectorOf(target), element);
    const found = "problem" in first && "label" in target ? await this.findFieldBesideLabel(target.label, element) : first;

    if ("problem" in found) {
      return { problem: `Target not found: ${element} (${found.problem})` };
    }

    if (found.box.visible !== true) {
      return { problem: `Target not visible: ${element}` };
    }

    if (found.box.secret === true && step.action === "type") {
      return { problem: `${element} is a password field; a demonstration never types a secret.` };
    }

    return { point: centerOf(found.box), selector: found.selector, element, typesWhole: found.box.typesWhole === true };
  }

  private async findTarget(selector: string, element: string): Promise<TargetBox> {
    const box = await this.browser.evaluate(TARGET_SCRIPT, { selector, element });

    return "problem" in box ? { problem: String(box.problem) } : { box, selector };
  }

  // Older forms often have a <label> that isn't linked to its field (no for=), so Playwright's label lookup finds nothing.
  private async findFieldBesideLabel(label: string, element: string): Promise<TargetBox> {
    const tagged = await this.browser.evaluate(fieldBesideLabelScript(label));

    return "problem" in tagged ? { problem: String(tagged.problem) } : this.findTarget(FIELD_BESIDE_LABEL, element);
  }

  // The step's screenshot, with its caption and highlight drawn by the page; they stay until the next step's.
  private async showBefore(scenario: Scenario, index: number, frames: PlannedShot["frames"], result: RenderResult, found: FoundTarget | null): Promise<string | null> {
    if (frames.length === 0) {
      return null;
    }

    const step = scenario.steps[index];
    const overlay = await this.overlay(step, found);

    return overlay ?? this.shoot(scenario, { step: index, moment: "before", frames }, result);
  }

  private async overlay(step: ScenarioStep, found: FoundTarget | null): Promise<string | null> {
    for (const { script, element } of overlayScripts(step, found)) {
      const drawn = await this.browser.evaluate(script, element);

      if ("problem" in drawn) {
        return `Could not draw the caption or highlight: ${drawn.problem}`;
      }
    }

    return null;
  }

  private async act(scenario: Scenario, index: number, cursor: Point, result: RenderResult, found: FoundTarget | null): Promise<string | null> {
    const step = scenario.steps[index];

    if (step.action === "type" && found) {
      return this.type(scenario, index, step, cursor, result, found);
    }

    if (step.action === "wait") {
      return await this.waitForText(step.text) ?? this.settle();
    }

    const action = actionOf(step, found);

    if (!action) {
      return null;
    }

    const problem = await this.browser.run(action.tool, action.input);

    if (problem && SLOW_ACTION.test(problem) && LOADING_ACTIONS.includes(step.action)) {
      return await this.waitForPage() ?? this.settle();
    }

    return problem ?? this.settle();
  }

  // Click into the field, then fill it in growing prefixes with a screenshot each, so the text appears at a fixed rate.
  // A date or time field rejects a partial value, so it gets the whole text at once.
  private async type(scenario: Scenario, index: number, step: TypeStep, cursor: Point, result: RenderResult, found: FoundTarget): Promise<string | null> {
    const target = { target: found.selector, element: found.element };
    const chunks = found.typesWhole ? [step.text] : typingChunks(step.text);
    let problem = await this.browser.run("browser_click", target);

    for (let at = 0; at < chunks.length && !problem; at++) {
      problem = await this.typeChunk(scenario, index, target, { previous: chunks[at - 1] ?? "", chunk: chunks[at] }, cursor, result);
    }

    if (!problem && step.submit) {
      problem = await this.browser.run("browser_press_key", { key: "Enter" });
    }

    return problem ?? this.settle();
  }

  private async typeChunk(scenario: Scenario, index: number, target: ToolTarget, text: { previous: string; chunk: string }, cursor: Point, result: RenderResult): Promise<string | null> {
    const typed = await this.browser.run("browser_type", { ...target, text: text.chunk });

    return typed ?? this.shoot(scenario, { step: index, moment: "typing", frames: [typingFrame(text.previous, text.chunk, cursor)] }, result);
  }

  private async finish(scenario: Scenario, cursor: Point, result: RenderResult): Promise<void> {
    const cleared = await this.browser.evaluate(CLEAR_OVERLAYS_SCRIPT);
    const shot = "problem" in cleared ? cleared.problem : await this.shoot(scenario, { step: null, moment: "final", frames: [finalFrame(cursor)] }, result);

    if (shot) {
      result.problems.push(`Final screenshot failed: ${shot}`);

      return;
    }

    const probe = await this.browser.evaluate(endStateScript(scenario.endState.visibleText));

    if ("problem" in probe) {
      result.problems.push(`Could not read the final page: ${probe.problem}`);

      return;
    }

    result.endState = { path: typeof probe.path === "string" ? probe.path : null, missingText: Array.isArray(probe.missing) ? probe.missing.map(String) : scenario.endState.visibleText };
  }

  private async shoot(scenario: Scenario, planned: PlannedShot, result: RenderResult): Promise<string | null> {
    const file = `render-${scenario.name}-${String(result.shots.length).padStart(2, "0")}.png`;
    const captured = await this.camera.captureFrame(file);

    if ("problem" in captured) {
      return `Screenshot failed: ${captured.problem}`;
    }

    result.shots.push({ ...planned, ...captured, width: captured.raster.width, height: captured.raster.height });

    return null;
  }

  private settle(): Promise<string | null> {
    return this.browser.run("browser_wait_for", { time: SETTLE_MS / 1000 });
  }
}

function actionOf(step: ScenarioStep, found: FoundTarget | null): { tool: string; input: Record<string, unknown> } | null {
  const target = found ? { target: found.selector, element: found.element } : {};

  switch (step.action) {
    case "navigate":
      return { tool: "browser_navigate", input: { url: step.url } };
    case "click":
      return { tool: "browser_click", input: target };
    case "select":
      return { tool: "browser_select_option", input: { ...target, values: [step.value] } };
    case "press":
      return { tool: "browser_press_key", input: { key: step.key } };
    default:
      return null;
  }
}

/** What to clear and draw before the step's screenshot: last step's overlays go, this step's caption and highlight come. */
function overlayScripts(step: ScenarioStep, found: FoundTarget | null): { script: string; element?: { selector: string; element: string } }[] {
  const caption = step.action === "caption" ? step.text : "caption" in step ? step.caption : undefined;

  return [
    { script: CLEAR_OVERLAYS_SCRIPT },
    ...(caption ? [{ script: captionScript(caption) }] : []),
    ...(step.action === "highlight" && found ? [{ script: HIGHLIGHT_SCRIPT, element: { selector: found.selector, element: found.element } }] : []),
  ];
}

/** The target as the acting browser tools take it. */
function toolTarget(target: ScenarioTarget): ToolTarget {
  return { target: selectorOf(target), element: describeTarget(target) };
}

function centerOf(box: Record<string, unknown>): Point {
  const x = Number(box.x) + Number(box.width) / 2;
  const y = Number(box.y) + Number(box.height) / 2;

  return { x: clamp(Math.round(x), VIEWPORT.width - 1), y: clamp(Math.round(y), VIEWPORT.height - 1) };
}

function clamp(value: number, max: number): number {
  return Math.min(max, Math.max(0, value));
}

function stepOutcome(index: number, step: ScenarioStep, problem: string | null): GuideGateStep {
  const target = targetOf(step);

  return { index, action: step.action, target: target ? describeTarget(target) : null, ok: problem === null, problem };
}

function isClean(result: RenderResult): boolean {
  return result.problems.length === 0 && result.steps.every((step) => step.ok);
}
