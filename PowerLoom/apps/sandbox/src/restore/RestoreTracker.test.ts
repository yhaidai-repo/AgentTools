import assert from "node:assert/strict";
import { test } from "node:test";
import { RestoreBudget } from "./RestoreBudget";
import { RestoreTracker } from "./RestoreTracker";

test("a character split across two chunks of a step's output reads whole in its last line", async () => {
  const tracker = new RestoreTracker(new RestoreBudget(60_000));
  const bytes = Buffer.from("Restored café\n", "utf8");
  const split = bytes.indexOf(0xc3) + 1;

  tracker.stepStarted("dotnet restore");
  tracker.printed(bytes.subarray(0, split));
  tracker.printed(bytes.subarray(split));

  assert.equal((await tracker.progress()).lastLine, "Restored café");
});
