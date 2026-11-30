import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canAddMailbox, gmailSummary, mailboxesOfKind } from "./mailKinds";

describe("the Gmail line of Mail", () => {
  it("counts the mailboxes and says where they are managed", () => {
    assert.equal(gmailSummary(0), "Gmail: set up under Google.");
    assert.equal(gmailSummary(1), "Gmail: 1 mailbox, managed under Google.");
    assert.equal(gmailSummary(3), "Gmail: 3 mailboxes, managed under Google.");
  });
});

describe("the mailboxes of one kind", () => {
  it("keeps only that kind, so the Google block lists Gmail and Mail the rest", () => {
    const all = [{ kind: "gmail", id: "a" }, { kind: "imap", id: "b" }, { kind: "gmail", id: "c" }];

    assert.deepEqual(mailboxesOfKind(all, "gmail").map((mailbox) => mailbox.id), ["a", "c"]);
    assert.deepEqual(mailboxesOfKind(all, "imap").map((mailbox) => mailbox.id), ["b"]);
  });

  it("can't add a Gmail mailbox without the Google client, but can add the others", () => {
    assert.equal(canAddMailbox("gmail", false), false);
    assert.equal(canAddMailbox("gmail", true), true);
    assert.equal(canAddMailbox("imap", false), true);
    assert.equal(canAddMailbox("microsoft365", false), true);
  });
});
