import type { PlannedFrame } from "./models/PlannedFrame";
import type { PlannedShot } from "./models/PlannedShot";
import type { Point } from "./models/Point";
import type { Scenario, ScenarioStep } from "./scenarioSchema";
import { CAPTION_HOLD_MS, CLICK_PULSE_MS, CURSOR_MOVE_MS, CURSOR_START, FINAL_HOLD_MS, FRAME_MS, HIGHLIGHT_HOLD_MS, OPENING_HOLD_MS, STEP_HOLD_MS, TYPE_CHAR_MS, TYPE_MAX_FRAMES, VIEWPORT } from "./timing";

const CLICKING = new Set(["click", "type", "select"]);

// The renderer's frame plan (pure: the same scenario and target positions give the same frames). A step's screenshot
// is held, then the cursor glides to the target and pulses on a click; the action runs after these frames.
export function beforeStepFrames(step: ScenarioStep, from: Point, to: Point | null, first: boolean): PlannedFrame[] {
  if (step.action === "wait") {
    return [];
  }

  const hold = still(from, first ? OPENING_HOLD_MS : STEP_HOLD_MS);

  if (step.action === "caption") {
    return [still(from, CAPTION_HOLD_MS)];
  }

  if (!to) {
    return [hold];
  }

  return [hold, ...cursorPath(from, to), ...arrival(step, to)];
}

/** The cursor's eased glide; the last frame is on the target. Nothing when it is already there. */
export function cursorPath(from: Point, to: Point): PlannedFrame[] {
  if (from.x === to.x && from.y === to.y) {
    return [];
  }

  const count = CURSOR_MOVE_MS / FRAME_MS;

  return Array.from({ length: count }, (_, index) => still(between(from, to, easeInOut((index + 1) / count)), FRAME_MS));
}

/** The typed text in growing prefixes, one screenshot each; the last is the whole text. */
export function typingChunks(text: string): string[] {
  const count = Math.min(TYPE_MAX_FRAMES, text.length);

  return Array.from({ length: count }, (_, index) => text.slice(0, Math.round((text.length * (index + 1)) / count)));
}

/** A typing screenshot shows as long as its new characters take to type. */
export function typingFrame(previous: string, chunk: string, cursor: Point): PlannedFrame {
  return still(cursor, Math.max(FRAME_MS, (chunk.length - previous.length) * TYPE_CHAR_MS));
}

export function finalFrame(cursor: Point): PlannedFrame {
  return still(cursor, FINAL_HOLD_MS);
}

/** Where the cursor rests after the step: on its target, or where it was. */
export function cursorAfter(from: Point, to: Point | null): Point {
  return to ?? from;
}

/** The whole plan for known target centres (one per step, null for a step without a target). */
export function planScenario(scenario: Scenario, targets: (Point | null)[]): PlannedShot[] {
  const shots: PlannedShot[] = [];
  let cursor = CURSOR_START;

  scenario.steps.forEach((step, index) => {
    const to = targets[index] ?? null;
    const frames = beforeStepFrames(step, cursor, to, index === 0);

    if (frames.length > 0) {
      shots.push({ step: index, moment: "before", frames });
    }

    cursor = cursorAfter(cursor, to);
    shots.push(...typingShots(step, index, cursor));
  });

  shots.push({ step: null, moment: "final", frames: [finalFrame(cursor)] });

  return shots;
}

/** The plan's frames and length when every target sits in the far corner: what validation holds against the limits. */
export function worstCase(scenario: Scenario): { frames: number; durationMs: number } {
  const corners = scenario.steps.map((step, index) => ("target" in step ? cornerFor(index) : null));
  const frames = planScenario(scenario, corners).flatMap((shot) => shot.frames);

  return { frames: frames.length, durationMs: frames.reduce((sum, frame) => sum + frame.delayMs, 0) };
}

function typingShots(step: ScenarioStep, index: number, cursor: Point): PlannedShot[] {
  if (step.action !== "type") {
    return [];
  }

  const chunks = typingChunks(step.text);

  return chunks.map((chunk, at) => ({ step: index, moment: "typing", frames: [typingFrame(chunks[at - 1] ?? "", chunk, cursor)] }));
}

function arrival(step: ScenarioStep, to: Point): PlannedFrame[] {
  if (step.action === "highlight") {
    return [still(to, HIGHLIGHT_HOLD_MS)];
  }

  if (!CLICKING.has(step.action)) {
    return [];
  }

  const count = CLICK_PULSE_MS / FRAME_MS;

  return Array.from({ length: count }, (_, index) => ({ cursor: to, pulse: index / count, delayMs: FRAME_MS }));
}

function cornerFor(index: number): Point {
  return index % 2 === 0 ? { x: 0, y: 0 } : { x: VIEWPORT.width - 1, y: VIEWPORT.height - 1 };
}

function still(cursor: Point, delayMs: number): PlannedFrame {
  return { cursor, pulse: null, delayMs };
}

function between(from: Point, to: Point, t: number): Point {
  return { x: Math.round(from.x + (to.x - from.x) * t), y: Math.round(from.y + (to.y - from.y) * t) };
}

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}
