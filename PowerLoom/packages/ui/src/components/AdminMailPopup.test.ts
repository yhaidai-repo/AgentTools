import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AdminMailNotice } from "@powerloom/core";
import { Children, type ReactElement, type ReactNode, createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdminMailCard } from "./AdminMailPopup";

const NOTICE: AdminMailNotice = { id: 7, sender: "admin@author.example", subject: "Your report was answered", receivedAt: "2026-12-01T08:00:00Z", inboxKind: "gmail", internetMessageId: "abc@mail.example.com" };

function render(notice: AdminMailNotice = NOTICE, more = 0): string {
  return renderToStaticMarkup(createElement(AdminMailCard, { notice, more, onDismiss: () => undefined }));
}

describe("the mail from the admin address in the corner", () => {
  it("shows the sender, the subject and when it came, in the update popup's card", () => {
    const html = render();

    assert.match(html, /class="update-popup tone-accent"/);
    assert.match(html, /admin@author\.example/);
    assert.match(html, /Your report was answered/);
    assert.match(html, /<time dateTime="2026-12-01T08:00:00\.000Z"/);
  });

  it("offers Dismiss and Open inbox, which opens a new tab at the mail", () => {
    const html = render();

    assert.match(html, /<button type="button" class="secondary">Dismiss<\/button>/);
    assert.match(html, /<a href="https:\/\/mail\.google\.com\/mail\/u\/0\/#search\/rfc822msgid:abc%40mail\.example\.com" class="button" target="_blank" rel="noreferrer">Open inbox<\/a>/);
  });

  it("links Microsoft 365 to its mail page", () => {
    assert.match(render({ ...NOTICE, inboxKind: "microsoft365" }), /href="https:\/\/outlook\.office\.com\/mail\/"/);
  });

  it("shows no Open inbox for another IMAP server, and no placeholder in its place", () => {
    const html = render({ ...NOTICE, inboxKind: "other" });

    assert.doesNotMatch(html, /Open inbox/);
    assert.match(html, /Dismiss/);
  });

  it("shows +N for the mails behind the latest, and nothing for a single one", () => {
    assert.match(render(NOTICE, 3), /<span class="update-more">\+3<\/span>/);
    assert.doesNotMatch(render(NOTICE, 0), /update-more/);
  });

  it("runs Dismiss when its button is pressed", () => {
    let dismissed = 0;
    const card = AdminMailCard({ notice: NOTICE, more: 0, onDismiss: () => { dismissed += 1; } });
    const dismiss = buttonLabelled(card, "Dismiss");

    dismiss?.props.onClick();

    assert.equal(dismissed, 1);
  });
});

function buttonLabelled(node: ReactNode, label: string): ReactElement<{ onClick: () => void }> | undefined {
  if (!isValidElement<{ children?: ReactNode; onClick: () => void }>(node)) {
    return undefined;
  }

  if (node.type === "button" && node.props.children === label) {
    return node as ReactElement<{ onClick: () => void }>;
  }

  return Children.toArray(node.props.children).map((child) => buttonLabelled(child, label)).find((found) => found !== undefined);
}
