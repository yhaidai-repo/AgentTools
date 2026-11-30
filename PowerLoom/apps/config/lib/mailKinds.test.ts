import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canAddMailbox, mailboxesOfKind } from "./mailKinds";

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
