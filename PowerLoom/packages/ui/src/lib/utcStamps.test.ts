import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { replaceUtcStamps } from "./utcStamps";

const marked = (text: string) => replaceUtcStamps(text, (moment) => `<${moment.toISOString()}>`);

describe("replaceUtcStamps", () => {
  it("finds the stamp of a usage limit's reason", () => {
    assert.equal(marked("ChatGPT subscription limit reached, resets at 2026-11-10 15:00 UTC"), "ChatGPT subscription limit reached, resets at <2026-11-10T15:00:00.000Z>");
  });

  it("finds the backend's and ISO stamps", () => {
    assert.equal(marked("no answer from the runner since 2026-10-16 12:19:13Z."), "no answer from the runner since <2026-10-16T12:19:13.000Z>.");
    assert.equal(marked("FAILED at 2026-10-16T12:19:13.250Z: x"), "FAILED at <2026-10-16T12:19:13.250Z>: x");
    assert.equal(marked("sent 2026-10-16T12:19:13.1234567+00:00"), "sent <2026-10-16T12:19:13.123Z>");
  });

  it("leaves days, unlabelled times and impossible stamps as they are", () => {
    const text = "sprint ends 2026-10-16, at 2026-10-16 12:19, in 2026-13-45 12:00 UTC";

    assert.equal(marked(text), text);
  });
});
