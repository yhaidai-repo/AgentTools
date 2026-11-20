import assert from "node:assert/strict";
import { test } from "node:test";
import { chosenFiles, outcomeOf } from "./keptFiles";

const notes = new File(["a"], "notes.txt");
const shot = new File(["b"], "shot.png");
const failed = { ok: false, message: "No" };

function formWith(...files: File[]): FormData {
  const data = new FormData();

  for (const file of files) {
    data.append("files", file);
  }

  return data;
}

test("chosenFiles lists the picked files", () => {
  assert.deepEqual(chosenFiles(formWith(notes, shot), "files"), [notes, shot]);
});

test("chosenFiles ignores the empty file an untouched input posts", () => {
  assert.deepEqual(chosenFiles(formWith(new File([], "")), "files"), []);
});

test("files are kept after a failed create", () => {
  assert.deepEqual(outcomeOf(failed, formWith(notes), "files").restore, [notes]);
});

test("a second failed create hands the files back as a new array", () => {
  const first = outcomeOf(failed, formWith(notes), "files");
  const second = outcomeOf(failed, formWith(notes), "files");

  assert.deepEqual(second.restore, [notes]);
  assert.notEqual(second.restore, first.restore);
});

test("files are cleared after a successful create", () => {
  assert.equal(outcomeOf({ ok: true, message: "" }, formWith(notes), "files").restore, undefined);
});

test("nothing is restored when no file was chosen", () => {
  assert.equal(outcomeOf(failed, formWith(new File([], "")), "files").restore, undefined);
});
