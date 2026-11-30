import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { MailKind } from "@/lib/mailKinds";
import { MailboxList } from "./MailboxList";

function render(kind: MailKind): string {
  // Match the isolated JSX runner's React binding without changing Next's component compilation.
  const previous = Reflect.get(globalThis, "React");

  Reflect.set(globalThis, "React", React);

  try {
    return renderToStaticMarkup(createElement(MailboxList, { kind, mailboxes: [], hasGoogleClient: true }));
  } finally {
    if (previous === undefined) {
      Reflect.deleteProperty(globalThis, "React");
    } else {
      Reflect.set(globalThis, "React", previous);
    }
  }
}

it("names its own kind when it has no mailbox, never claiming the vault has none", () => {
  assert.match(render("microsoft365"), /No Microsoft mailboxes\./);
  assert.match(render("gmail"), /No Gmail mailboxes\./);
  assert.match(render("imap"), /No IMAP mailboxes\./);
  assert.equal(render("gmail").includes("No mailboxes yet"), false);
});

it("offers the Add mailbox form folded, so a saved mailbox's form never stays open below its row", () => {
  const html = render("imap");

  assert.match(html, /<details class="add-form"><summary>\+ Add mailbox<\/summary>/);
  assert.doesNotMatch(html, /<details[^>]* open/);
  assert.doesNotMatch(html, /Saved\./);
});

it("keeps no Saved. line of its own after an add, so the new row's result line is the only one", () => {
  const source = readFileSync(new URL("./AddMailbox.tsx", import.meta.url), "utf8");

  assert.doesNotMatch(source, /ResultLine|setSaved/);
});
