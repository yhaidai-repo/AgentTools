import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { it } from "node:test";
import { runAfterConfirm } from "./runAfterConfirm";

it("asks first and starts the action only once the question is accepted", async () => {
  const steps: string[] = [];
  let answer: (accepted: boolean) => void = () => undefined;
  const confirm = () => {
    steps.push("asked");

    return new Promise<boolean>((resolve) => { answer = resolve; });
  };

  const done = runAfterConfirm(confirm, { message: "Disconnect?" }, () => steps.push("ran"));

  assert.deepEqual(steps, ["asked"]);

  answer(true);
  await done;

  assert.deepEqual(steps, ["asked", "ran"]);
});

it("never starts the action when the question is declined", async () => {
  let ran = false;

  await runAfterConfirm(async () => false, { message: "Disconnect?" }, () => { ran = true; });

  assert.equal(ran, false);
});

it("is how the mailbox row disconnects: the question is never asked inside the transition", () => {
  const row = readFileSync(new URL("../app/settings/MailboxRow.tsx", import.meta.url), "utf8");

  assert.match(row, /runAfterConfirm\(/);
  assert.doesNotMatch(row, /startTransition\(async \(\) => \{\s*if \(await confirmDialog/);
});
