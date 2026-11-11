import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isUsageLimitMessage } from "./isUsageLimitMessage";
import { usageLimitResetsAt } from "./usageLimitResetsAt";

const now = new Date("2026-11-10T10:00:00Z");

function resets(message: string, at = now): string | null {
  return usageLimitResetsAt(message, at)?.toISOString() ?? null;
}

describe("isUsageLimitMessage", () => {
  it("knows the Codex, Claude and API limit texts and an HTTP 429 status", () => {
    const limits = [
      "You've hit your usage limit. Upgrade to Pro or try again at 3:45 PM.",
      "You’ve hit your usage limit.",
      "Claude AI usage limit reached|1793000000",
      "You've hit your limit · resets 3pm (UTC)",
      "5-hour limit reached ∙ resets 2pm",
      "Weekly limit reached ∙ resets Nov 14, 9am",
      "Claude spend limit reached (daily; resets 3pm)",
      "Monthly spend limit reached",
      "429 Rate limit reached for gpt-6.1 in organization org-1 on tokens per min",
      "You exceeded your current quota, please check your plan and billing details.",
      "Your credit balance is too low to access the Anthropic API",
      "API Error: 429 Too Many Requests",
      "unexpected status 429 from the server",
      "HTTP 429",
      "{\"status\":429,\"error\":\"slow down\"}",
    ];

    for (const text of limits) {
      assert.equal(isUsageLimitMessage(text), true, text);
    }
  });

  it("does not take texts that only mention a limit, a quota or the number 429 for a provider limit", () => {
    const others = [
      "Disk quota exceeded",
      "Budget limit reached",
      "Budget exceeded: the run cost more than 5 USD",
      "Subagent nesting limit reached",
      "Context limit reached · /compact or /clear to continue",
      "429 rows affected",
      "could not read line 4290 of the file",
      "tool host disabled",
      "The rate limit docs are in the wiki.",
      "maxTurns limit exceeded",
      "Error: 429 rows were updated",
    ];

    for (const text of others) {
      assert.equal(isUsageLimitMessage(text), false, text);
    }
  });
});

describe("usageLimitResetsAt", () => {
  it("reads an epoch after the limit text, in seconds or milliseconds", () => {
    assert.equal(resets("Claude AI usage limit reached|1794513600"), "2026-11-12T20:00:00.000Z");
    assert.equal(resets("Claude AI usage limit reached|1794513600000"), "2026-11-12T20:00:00.000Z");
  });

  it("reads a date and time with a zone, an offset or none (the runner's zone, like a clock time)", () => {
    assert.equal(resets("rate limit, resets at 2026-11-11T08:30:00Z"), "2026-11-11T08:30:00.000Z");
    assert.equal(resets("limit reached, resets 2026-11-12 00:00 UTC"), "2026-11-12T00:00:00.000Z");
    assert.equal(resets("resets 2026-11-12T10:00:00+02:00"), "2026-11-12T08:00:00.000Z");
    assert.equal(resets("resets 2026-11-12 10:00 (America/New_York)"), "2026-11-12T15:00:00.000Z");
    assert.equal(usageLimitResetsAt("resets 2026-11-12T10:00:00", now)?.getTime(), new Date(2026, 10, 12, 10, 0, 0).getTime());
    assert.equal(usageLimitResetsAt("try again at Nov 12th, 2026 10:00 AM", now)?.getTime(), new Date(2026, 10, 12, 10, 0, 0).getTime());
  });

  it("reads the reset of a spend limit", () => {
    assert.equal(resets("Claude spend limit reached (daily; resets 3pm (UTC))"), "2026-11-10T15:00:00.000Z");
    assert.equal(resets("Spend limit reached (monthly; resets Dec 1, 12am (UTC))"), "2026-12-01T00:00:00.000Z");
    assert.equal(resets("Spend limit reached (daily; resets in 3 hours)"), "2026-11-10T13:00:00.000Z");
  });

  it("reads a wait down to milliseconds", () => {
    assert.equal(usageLimitResetsAt("429 Rate limit reached. Please try again in 500ms.", now)?.getTime(), now.getTime() + 500);
    assert.equal(usageLimitResetsAt("429 Rate limit reached. Please try again in 1.5s", now)?.getTime(), now.getTime() + 1500);
    assert.equal(usageLimitResetsAt("try again in 2 milliseconds", now)?.getTime(), now.getTime() + 2);
  });

  it("reads a wait in words or compact units", () => {
    assert.equal(resets("You've hit your usage limit. Try again in 3 days 2 hours 5 minutes."), "2026-11-13T12:05:00.000Z");
    assert.equal(resets("429 Rate limit reached. Please try again in 6m0s."), "2026-11-10T10:06:00.000Z");
    assert.equal(resets("429 Too Many Requests. Retry after 20 seconds"), "2026-11-10T10:00:20.000Z");
    assert.equal(resets("429 Too Many Requests, retry-after: 30"), "2026-11-10T10:00:30.000Z");
  });

  it("is not blocked by a time in the text that has already passed", () => {
    assert.equal(resets("Request at 2026-11-10T09:00:00Z hit your usage limit. Try again in 20 minutes."), "2026-11-10T10:20:00.000Z");
  });

  it("reads a clock time with a date and a zone", () => {
    assert.equal(resets("try again at Nov 14th, 2026 3:45 PM (UTC)"), "2026-11-14T15:45:00.000Z");
    assert.equal(resets("You've hit your limit · resets 3pm (America/New_York)"), "2026-11-10T20:00:00.000Z");
    assert.equal(resets("resets 15:30 (UTC)"), "2026-11-10T15:30:00.000Z");
  });

  it("reads a clock time in the runner's zone, the next day when today's has passed", () => {
    const found = usageLimitResetsAt("try again at 11:30 PM.", now)!;
    const twentyFourHour = usageLimitResetsAt("try again at 23:30.", now)!;

    assert.equal(found.getHours(), 23);
    assert.equal(found.getMinutes(), 30);
    assert.ok(found.getTime() > now.getTime());
    assert.ok(found.getTime() - now.getTime() <= 86_400_000);
    assert.equal(twentyFourHour.getTime(), found.getTime());
  });

  it("rolls a month and day without a year into the next year once this year's has passed", () => {
    assert.equal(resets("resets Jan 2 at 9:00 AM (UTC)", new Date("2026-12-30T10:00:00Z")), "2027-01-02T09:00:00.000Z");
    assert.equal(resets("resets Dec 31, 9am (UTC)", new Date("2026-12-30T10:00:00Z")), "2026-12-31T09:00:00.000Z");
  });

  it("takes a month and day that has just passed as now, and one far past as next year's only when that is near", () => {
    const ten = new Date("2026-11-10T10:00:00Z");

    assert.equal(resets("resets Nov 9, 10am (UTC)", ten), null);
    assert.equal(resets("resets Nov 9, 9am (UTC)", ten), null);
    assert.equal(resets("resets Nov 8, 10am (UTC)", ten), null);
    assert.equal(resets("resets Oct 25, 10am (UTC)", ten), null);
    assert.equal(resets("resets Nov 12, 10am (UTC)", ten), "2026-11-12T10:00:00.000Z");
    assert.equal(resets("resets Jan 2, 10am (UTC)", new Date("2026-12-30T10:00:00Z")), "2027-01-02T10:00:00.000Z");
  });

  it("is null without a time, with a time that has passed, or with a zone it does not know", () => {
    assert.equal(resets("You've hit your usage limit."), null);
    assert.equal(resets("limit, resets at 2026-11-09T08:30:00Z"), null);
    assert.equal(resets("resets 3pm (Not/AZone)"), null);
    assert.equal(resets("try again at Nov 9th, 2026 3:45 PM (UTC)"), null);
  });
});
