import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { filterHint, isMailboxRemoved, mailboxOptions, REMOVED_MAILBOX_LABEL } from "./mailFilter";

const mailboxes = [{ id: "mbx-1", name: "Work" }, { id: "mbx-2", name: "Home" }];

describe("the New mail filter's mailbox", () => {
  it("lists the connected mailboxes, and a named mailbox that is gone as Removed mailbox", () => {
    assert.deepEqual(mailboxOptions(mailboxes, ""), mailboxes);
    assert.deepEqual(mailboxOptions(mailboxes, "mbx-2"), mailboxes);
    assert.deepEqual(mailboxOptions(mailboxes, "mbx-9"), [...mailboxes, { id: "mbx-9", name: REMOVED_MAILBOX_LABEL }]);
  });

  it("calls a mailbox removed only when mailboxes could be read and none has its id", () => {
    assert.equal(isMailboxRemoved({ mailbox: "mbx-9" }, mailboxes), true);
    assert.equal(isMailboxRemoved({ mailbox: "mbx-9" }, []), true);
    assert.equal(isMailboxRemoved({ mailbox: "mbx-1" }, mailboxes), false);
    assert.equal(isMailboxRemoved({ mailbox: "mbx-9" }, null), false);
    assert.equal(isMailboxRemoved({ mailbox: " " }, mailboxes), false);
    assert.equal(isMailboxRemoved(null, mailboxes), false);
  });
});

describe("the New mail filter's hint", () => {
  it("asks for a sender or a subject until one is set, and a mailbox or DMARC alone is not enough", () => {
    assert.equal(filterHint(null), "Needs a sender or a subject.");
    assert.equal(filterHint({ mailbox: "mbx-1", requireDmarcPass: true, sender: "  ", subject: "" }), "Needs a sender or a subject.");
    assert.equal(filterHint({ sender: "vendor.test" }), null);
    assert.equal(filterHint({ subject: "invoice" }), null);
  });
});
