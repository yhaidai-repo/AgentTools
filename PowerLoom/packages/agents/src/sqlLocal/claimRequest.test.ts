import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { claimRequestText, parseClaimRequest, releaseRequestText, untilText } from "./claimRequest";

const until = new Date("2026-11-08T10:00:00Z");

describe("claimRequestText", () => {
  it("writes the name, minutes, end, owner and note in one line", () => {
    const text = claimRequestText({ name: "dev", minutes: 30, until, owner: "powerloom-run-7", note: "fixing the orders table" });

    assert.equal(text, "claim dev for 30 min until 2026-11-08T10:00:00Z by powerloom-run-7: fixing the orders table");
  });

  it("leaves the colon out without a note, and puts a note on one line", () => {
    assert.equal(claimRequestText({ name: "dev", minutes: 5, until, owner: "o" }), "claim dev for 5 min until 2026-11-08T10:00:00Z by o");
    assert.equal(claimRequestText({ name: "dev", minutes: 5, until, owner: "o", note: "a\n  b" }), "claim dev for 5 min until 2026-11-08T10:00:00Z by o: a b");
  });

  it("drops the milliseconds of the end", () => {
    assert.equal(untilText(new Date("2026-11-08T10:00:00.987Z")), "2026-11-08T10:00:00Z");
  });
});

describe("parseClaimRequest", () => {
  it("reads back what claimRequestText wrote, with and without a note", () => {
    const withNote = parseClaimRequest(claimRequestText({ name: "dev", minutes: 45, until, owner: "powerloom-chat-ab12", note: "step 1: rebuild" }));
    const without = parseClaimRequest(claimRequestText({ name: "dev-2", minutes: 1, until, owner: "powerloom-run-7" }));

    assert.deepEqual(withNote, { name: "dev", minutes: 45, until, owner: "powerloom-chat-ab12", note: "step 1: rebuild" });
    assert.deepEqual(without, { name: "dev-2", minutes: 1, until, owner: "powerloom-run-7", note: "" });
  });

  it("is null for text that is no claim: a release, other requests, a bad end", () => {
    assert.equal(parseClaimRequest(releaseRequestText("dev", "powerloom-run-7")), null);
    assert.equal(parseClaimRequest("provision dev"), null);
    assert.equal(parseClaimRequest("claim dev for 30 min until tomorrow by o"), null);
    assert.equal(parseClaimRequest(""), null);
  });
});

describe("releaseRequestText", () => {
  it("names the server and who released it", () => {
    assert.equal(releaseRequestText("dev", "powerloom-run-7"), "release dev by powerloom-run-7");
  });
});
