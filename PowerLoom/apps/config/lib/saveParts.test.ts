import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { combinedSaveResult } from "./saveParts";

const SAVED = { ok: true, message: "Saved. The next import uses these settings." };

describe("the result of a card saved in parts", () => {
  it("is the saved message when every part that was sent saved, or wasn't sent", () => {
    const parts = [{ label: "Schedule", result: SAVED }, { label: "PBIs linked in mails", result: { ok: true, message: "Saved." } }, { label: "Trusted addresses", result: null }];

    assert.deepEqual(combinedSaveResult(parts, SAVED), SAVED);
  });

  it("names the part that failed, says the rest was saved, and is not ok", () => {
    const parts = [{ label: "Schedule", result: SAVED }, { label: "PBIs linked in mails", result: { ok: false, message: "Subjects are too long." } }];

    assert.deepEqual(combinedSaveResult(parts, SAVED), { ok: false, message: "PBIs linked in mails not saved: Subjects are too long. The rest was saved." });
  });

  it("names every failed part and doesn't say anything was saved when none was", () => {
    const parts = [{ label: "Schedule", result: { ok: false, message: "Bad cron." } }, { label: "PBIs linked in mails", result: { ok: false, message: "Down." } }];

    assert.deepEqual(combinedSaveResult(parts, SAVED), { ok: false, message: "Schedule not saved: Bad cron. PBIs linked in mails not saved: Down." });
  });
});
