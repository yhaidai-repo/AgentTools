import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inboxUrl } from "./inboxLink";

describe("where Open inbox goes", () => {
  it("finds the mail in Gmail by its Message-ID, URL-encoded", () => {
    assert.equal(inboxUrl({ inboxKind: "gmail", internetMessageId: "CAF=abc+1@mail.example.com" }), "https://mail.google.com/mail/u/0/#search/rfc822msgid:CAF%3Dabc%2B1%40mail.example.com");
  });

  it("opens Gmail's inbox when the mail has no Message-ID", () => {
    assert.equal(inboxUrl({ inboxKind: "gmail", internetMessageId: "" }), "https://mail.google.com/mail/u/0/#inbox");
  });

  it("opens Microsoft 365's mail page", () => {
    assert.equal(inboxUrl({ inboxKind: "microsoft365", internetMessageId: "a@b.example" }), "https://outlook.office.com/mail/");
  });

  it("has no address for another IMAP server", () => {
    assert.equal(inboxUrl({ inboxKind: "other", internetMessageId: "a@b.example" }), null);
  });
});
