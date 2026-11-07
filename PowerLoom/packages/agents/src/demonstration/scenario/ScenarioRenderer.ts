import type { ToolDefinition } from "@agenttools/runtime";
import type { GuideGateStep } from "@powerloom/core";
import { beforeStepFrames, cursorAfter, finalFrame, typingChunks, typingFrame } from "./framePlan";
import type { FrameCamera } from "./models/FrameCamera";
import type { PlannedShot } from "./models/PlannedShot";
import type { Point } from "./models/Point";
import type { RenderResult } from "./models/RenderResult";
import { CLEAR_OVERLAYS_SCRIPT, HIGHLIGHT_SCRIPT, TARGET_SCRIPT, captionScript, cookiesScript, endStateScript } from "./rendererScripts";
import { ScenarioBrowser } from "./ScenarioBrowser";
import type { Scenario, ScenarioSignIn, ScenarioStep, ScenarioTarget } from "./scenarioSchema";
import { describeTarget, selectorOf, targetOf } from "./targets";
import { COLOR_SCHEME, CURSOR_START, SETTLE_MS, VIEWPORT } from "./timing";

type Located = { point: Point } | { problem: string };
type TypeStep = Extract<ScenarioStep, { action: "type" }>;
type SignInField = ScenarioSignIn["fields"][number];

// A login can outlast the browser's action limit without failing: Enter times out while the page is still signing in,
// so signedInText decides, not the timeout.
const SLOW_ACTION = /Timeout \d+ms exceeded/;
const SIGN_IN_WAITS = 6;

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

  // The page must be on an allowed origin before the policy lets resize, media or cookies through.
  private async setUp(scenario: Scenario): Promise<string | null> {
    const calls: [string, Record<string, unknown>][] = [
      ["browser_navigate", { url: new URL(scenario.startUrl).origin + "/" }],
      ["browser_resize", VIEWPORT],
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
    let problem = await this.browser.run("browser_wait_for", { text });

    for (let wait = 1; wait < SIGN_IN_WAITS && problem && SLOW_ACTION.test(problem); wait++) {
      problem = await this.browser.run("browser_wait_for", { text });
    }

    return problem ? `Sign-in did not reach "${text}": ${problem}` : null;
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
    const shown = await this.showBefore(scenario, index, beforeStepFrames(step, cursor, to, index === 0), result);
    const problem = shown ?? await this.act(scenario, index, to ?? cursor, result);

    result.steps.push(stepOutcome(index, step, problem));

    return cursorAfter(cursor, to);
  }

  private async locate(step: ScenarioStep, target: ScenarioTarget): Promise<Located> {
    const found = await this.browser.evaluate(TARGET_SCRIPT, on(target));

    if ("problem" in found) {
      return { problem: `Target not found: ${describeTarget(target)} (${found.problem})` };
    }

    if (found.visible !== true) {
      return { problem: `Target not visible: ${describeTarget(target)}` };
    }

    if (found.secret === true && step.action === "type") {
      return { problem: `${describeTarget(target)} is a password field; a demonstration never types a secret.` };
    }

    return { point: centerOf(found) };
  }

  // The step's screenshot, with its caption and highlight drawn by the page; they stay until the next step's.
  private async showBefore(scenario: Scenario, index: number, frames: PlannedShot["frames"], result: RenderResult): Promise<string | null> {
    if (frames.length === 0) {
      return null;
    }

    const step = scenario.steps[index];
    const overlay = await this.overlay(step);

    return overlay ?? this.shoot(scenario, { step: index, moment: "before", frames }, result);
  }

  private async overlay(step: ScenarioStep): Promise<string | null> {
    for (const { script, element } of overlayScripts(step)) {
      const drawn = await this.browser.evaluate(script, element);

      if ("problem" in drawn) {
        return `Could not draw the caption or highlight: ${drawn.problem}`;
      }
    }

    return null;
  }

  private async act(scenario: Scenario, index: number, cursor: Point, result: RenderResult): Promise<string | null> {
    const step = scenario.steps[index];

    if (step.action === "type") {
      return this.type(scenario, index, step, cursor, result);
    }

    const action = actionOf(step);

    if (!action) {
      return null;
    }

    return await this.browser.run(action.tool, action.input) ?? this.settle();
  }

  // Click into the field, then fill it in growing prefixes with a screenshot each, so the text appears at a fixed rate.
  private async type(scenario: Scenario, index: number, step: TypeStep, cursor: Point, result: RenderResult): Promise<string | null> {
    const chunks = typingChunks(step.text);
    let problem = await this.browser.run("browser_click", toolTarget(step.target));

    for (let at = 0; at < chunks.length && !problem; at++) {
      problem = await this.typeChunk(scenario, index, step, { previous: chunks[at - 1] ?? "", chunk: chunks[at] }, cursor, result);
    }

    if (!problem && step.submit) {
      problem = await this.browser.run("browser_press_key", { key: "Enter" });
    }

    return problem ?? this.settle();
  }

  private async typeChunk(scenario: Scenario, index: number, step: TypeStep, text: { previous: string; chunk: string }, cursor: Point, result: RenderResult): Promise<string | null> {
    const typed = await this.browser.run("browser_type", { ...toolTarget(step.target), text: text.chunk });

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

    result.shots.push({ ...planned, ...captured });

    return null;
  }

  private settle(): Promise<string | null> {
    return this.browser.run("browser_wait_for", { time: SETTLE_MS / 1000 });
  }
}

function actionOf(step: ScenarioStep): { tool: string; input: Record<string, unknown> } | null {
  switch (step.action) {
    case "navigate":
      return { tool: "browser_navigate", input: { url: step.url } };
    case "click":
      return { tool: "browser_click", input: toolTarget(step.target) };
    case "select":
      return { tool: "browser_select_option", input: { ...toolTarget(step.target), values: [step.value] } };
    case "press":
      return { tool: "browser_press_key", input: { key: step.key } };
    case "wait":
      return { tool: "browser_wait_for", input: { text: step.text } };
    default:
      return null;
  }
}

/** What to clear and draw before the step's screenshot: last step's overlays go, this step's caption and highlight come. */
function overlayScripts(step: ScenarioStep): { script: string; element?: { selector: string; element: string } }[] {
  const caption = step.action === "caption" ? step.text : "caption" in step ? step.caption : undefined;

  return [
    { script: CLEAR_OVERLAYS_SCRIPT },
    ...(caption ? [{ script: captionScript(caption) }] : []),
    ...(step.action === "highlight" ? [{ script: HIGHLIGHT_SCRIPT, element: on(step.target) }] : []),
  ];
}

/** The target as browser_evaluate runs a function on it. */
function on(target: ScenarioTarget): { selector: string; element: string } {
  return { selector: selectorOf(target), element: describeTarget(target) };
}

/** The target as the acting browser tools take it. */
function toolTarget(target: ScenarioTarget): { target: string; element: string } {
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
