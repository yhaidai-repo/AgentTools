import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ChoiceGroup } from "../models/ChoiceGroup";
import { chosenAfterClick, initialChosen, isComplete } from "./choices";

const steps: ChoiceGroup = { name: "steps", legend: "Steps to run again", mode: "many", options: [{ value: "plan", label: "Plan" }, { value: "build", label: "Build" }], initial: [], min: 1 };
const how: ChoiceGroup = { name: "how", legend: "Each step", mode: "one", options: [{ value: "continue", label: "Continues" }, { value: "start-over", label: "Starts over" }], initial: ["continue"], min: 1 };

describe("the choices of a confirm window", () => {
  it("start with each group's initial values, copied", () => {
    const chosen = initialChosen([steps, how]);

    assert.deepEqual(chosen, { steps: [], how: ["continue"] });

    chosen.how.push("start-over");

    assert.deepEqual(how.initial, ["continue"]);
  });

  it("toggle in a group of many and replace in a group of one", () => {
    assert.deepEqual(chosenAfterClick(steps, [], "plan"), ["plan"]);
    assert.deepEqual(chosenAfterClick(steps, ["plan"], "build"), ["plan", "build"]);
    assert.deepEqual(chosenAfterClick(steps, ["plan", "build"], "plan"), ["build"]);
    assert.deepEqual(chosenAfterClick(how, ["continue"], "start-over"), ["start-over"]);
  });

  it("are complete only when every group has its minimum, so an empty choice can't go ahead", () => {
    assert.equal(isComplete([steps, how], { steps: [], how: ["continue"] }), false);
    assert.equal(isComplete([steps, how], { steps: ["plan"], how: ["continue"] }), true);
    assert.equal(isComplete([steps, how], { how: ["continue"] }), false);
    assert.equal(isComplete([], {}), true);
  });
});
