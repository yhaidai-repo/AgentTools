import assert from "node:assert/strict";
import { it } from "node:test";
import type { ActionResult } from "../models/ActionResult";
import { clearAfterSuccess, selectedCount } from "./TaskSelectionForm";

interface FakeBox {
  checked: boolean;
}

function fakeForm(boxes: FakeBox[]): HTMLFormElement {
  const querySelectorAll = (selector: string) => (selector.endsWith(":checked") ? boxes.filter((box) => box.checked) : boxes);

  return { querySelectorAll } as unknown as HTMLFormElement;
}

function taskBox(checked: boolean): FakeBox {
  return { checked };
}

const OK: ActionResult = { ok: true, message: "1 task(s) cancelled." };
const FAILED: ActionResult = { ok: false, message: "Could not cancel." };

it("unticks every row and counts none after an ok result", () => {
  const boxes = [taskBox(true), taskBox(false)];
  const form = fakeForm(boxes);

  clearAfterSuccess(form, OK);

  assert.equal(selectedCount(form), 0);
  assert.deepEqual(boxes.map((box) => box.checked), [false, false]);
});

it("keeps the selection after a failed result", () => {
  const boxes = [taskBox(true), taskBox(false)];
  const form = fakeForm(boxes);

  clearAfterSuccess(form, FAILED);

  assert.equal(selectedCount(form), 1);
  assert.deepEqual(boxes.map((box) => box.checked), [true, false]);
});

it("keeps the selection when there is no result yet", () => {
  const boxes = [taskBox(true)];
  const form = fakeForm(boxes);

  clearAfterSuccess(form, null);

  assert.equal(selectedCount(form), 1);
});

it("drops a ticked row that a refresh removed from the count", () => {
  const kept = taskBox(true);
  const removedByRefresh = taskBox(true);
  const beforeRefresh = fakeForm([kept, removedByRefresh]);

  assert.equal(selectedCount(beforeRefresh), 2);

  const afterRefresh = fakeForm([kept]);

  assert.equal(selectedCount(afterRefresh), 1);
});

it("counts nothing without a form", () => {
  assert.equal(selectedCount(null), 0);
});
