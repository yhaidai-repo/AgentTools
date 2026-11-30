import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Action } from "../models/Action";
import { saveScheduleFromForm } from "./scheduleForm";

function formOf(fields: Record<string, string>): FormData {
  const form = new FormData();

  for (const [name, value] of Object.entries({ type: "research", title: "Weekly look", description: "Check", cron: "0 9 * * 1", enabled: "on", ...fields })) {
    form.set(name, value);
  }

  return form;
}

function recordingRun(sent: Record<string, unknown>[]) {
  return async <I, O>(_action: Action<I, O>, input: unknown) => {
    sent.push(input as Record<string, unknown>);

    return { ok: true, value: null as O } as const;
  };
}

describe("saveScheduleFromForm", () => {
  it("sends the cron and no time zone, even from a form that still posts one", async () => {
    const sent: Record<string, unknown>[] = [];

    await saveScheduleFromForm(recordingRun(sent), "work", formOf({ timeZone: "Europe/Kyiv" }));
    await saveScheduleFromForm(recordingRun(sent), "work", formOf({}));

    assert.deepEqual(sent.map((input) => [input.cron, "timeZone" in input]), [["0 9 * * 1", false], ["0 9 * * 1", false]]);
  });
});
