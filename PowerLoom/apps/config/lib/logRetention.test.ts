import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { OperationsView } from "@powerloom/core";
import { changedLogRetention, logRetentionDaysOf } from "./logRetention";

const view = {
  saved: { toolCallRetentionDays: 30, dataAccessRetentionDays: null, unattributedRunEventDays: null, deadLetterRetentionDays: null },
  effective: { toolCallRetentionDays: 30, dataAccessRetentionDays: 365, unattributedRunEventDays: 90, deadLetterRetentionDays: 30 },
  defaults: { toolCallRetentionDays: 90, dataAccessRetentionDays: 365, unattributedRunEventDays: 90, deadLetterRetentionDays: 30 },
} as unknown as OperationsView;

function form(values: Record<string, string>): FormData {
  const data = new FormData();

  Object.entries(values).forEach(([name, value]) => data.set(name, value));

  return data;
}

describe("the cleanup card's log keep periods", () => {
  it("shows what applies now: the saved value, else the .env default", () => {
    assert.deepEqual(logRetentionDaysOf(view), { toolCallRetentionDays: 30, dataAccessRetentionDays: 365, unattributedRunEventDays: 90, deadLetterRetentionDays: 30 });
  });

  it("saves only the periods the form changed, so the others keep following the .env default", () => {
    const posted = form({ toolCallRetentionDays: "30", dataAccessRetentionDays: "180", unattributedRunEventDays: "90" });

    assert.deepEqual(changedLogRetention(posted, view), { dataAccessRetentionDays: 180 });
  });

  it("saves nothing when the form holds no log period", () => {
    assert.deepEqual(changedLogRetention(form({ trashDays: "30" }), view), {});
  });
});
