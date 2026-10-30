import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { beforeStepFrames, cursorPath, planScenario, typingChunks } from "./framePlan";
import type { PlannedFrame } from "./models/PlannedFrame";
import { scenarioSchema } from "./scenarioSchema";
import { CAPTION_HOLD_MS, CLICK_PULSE_MS, CURSOR_MOVE_MS, CURSOR_START, FINAL_HOLD_MS, FRAME_MS, OPENING_HOLD_MS, STEP_HOLD_MS, TYPE_CHAR_MS, TYPE_MAX_FRAMES } from "./timing";

const SAVE = { x: 900, y: 600 };
const FIELD = { x: 300, y: 200 };

const scenario = scenarioSchema.parse({
  name: "save-hosts",
  title: "Save",
  startUrl: "https://app.example.test/settings",
  steps: [
    { action: "type", target: { label: "Package hosts" }, text: "packages.example.test" },
    { action: "click", target: { role: "button", name: "Save" } },
    { action: "wait", text: "Saved." },
    { action: "caption", text: "The hosts are saved" },
  ],
  endState: { visibleText: ["Saved."] },
});

function duration(frames: PlannedFrame[]): number {
  return frames.reduce((sum, frame) => sum + frame.delayMs, 0);
}

describe("frame plan", () => {
  it("is the same for the same scenario and target positions", () => {
    assert.deepEqual(planScenario(scenario, [FIELD, SAVE, null, null]), planScenario(scenario, [FIELD, SAVE, null, null]));
  });

  it("holds the opening view, glides the cursor to the target with easing, then pulses", () => {
    const frames = beforeStepFrames(scenario.steps[1], FIELD, SAVE, true);
    const glide = frames.slice(1, 1 + CURSOR_MOVE_MS / FRAME_MS);
    const pulse = frames.slice(1 + CURSOR_MOVE_MS / FRAME_MS);

    assert.deepEqual(frames[0], { cursor: FIELD, pulse: null, delayMs: OPENING_HOLD_MS });
    assert.deepEqual(glide.at(-1)!.cursor, SAVE);
    assert.ok(glide[1].cursor!.x - glide[0].cursor!.x < glide[8].cursor!.x - glide[7].cursor!.x, "slow start, faster middle");
    assert.equal(pulse.length, CLICK_PULSE_MS / FRAME_MS);
    assert.ok(pulse.every((frame, index) => frame.pulse === index / pulse.length && frame.cursor === SAVE));
    assert.equal(duration(frames), OPENING_HOLD_MS + CURSOR_MOVE_MS + CLICK_PULSE_MS);
  });

  it("does not move a cursor that is already on the target, and gives a wait step no frames", () => {
    assert.deepEqual(cursorPath(SAVE, SAVE), []);
    assert.deepEqual(beforeStepFrames(scenario.steps[2], SAVE, null, false), []);
    assert.deepEqual(beforeStepFrames(scenario.steps[3], SAVE, null, false), [{ cursor: SAVE, pulse: null, delayMs: CAPTION_HOLD_MS }]);
  });

  it("types in at most eight growing prefixes timed by the characters each adds", () => {
    const chunks = typingChunks("packages.example.test");
    const plan = planScenario(scenario, [FIELD, SAVE, null, null]);
    const typing = plan.filter((shot) => shot.moment === "typing");

    assert.equal(chunks.length, TYPE_MAX_FRAMES);
    assert.equal(chunks.at(-1), "packages.example.test");
    assert.ok(chunks.every((chunk, index) => index === 0 || chunk.length > chunks[index - 1].length));
    assert.equal(duration(typing.flatMap((shot) => shot.frames)), "packages.example.test".length * TYPE_CHAR_MS);
    assert.deepEqual(typingChunks("ab"), ["a", "ab"]);
  });

  it("orders the shots before, typing and final, starts the cursor in the middle and ends on the last target", () => {
    const plan = planScenario(scenario, [FIELD, SAVE, null, null]);

    assert.deepEqual(plan.map((shot) => shot.moment), ["before", ...Array(TYPE_MAX_FRAMES).fill("typing"), "before", "before", "final"]);
    assert.deepEqual(plan[0].frames[0].cursor, CURSOR_START);
    assert.deepEqual(plan.at(-1)!.frames, [{ cursor: SAVE, pulse: null, delayMs: FINAL_HOLD_MS }]);
    assert.equal(plan[TYPE_MAX_FRAMES + 1].frames[0].delayMs, STEP_HOLD_MS);
  });
});
