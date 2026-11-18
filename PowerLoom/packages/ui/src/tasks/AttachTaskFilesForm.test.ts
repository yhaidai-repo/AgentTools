import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AttachTaskFilesForm } from "./AttachTaskFilesForm";

describe("AttachTaskFilesForm", () => {
  const html = renderToStaticMarkup(createElement(AttachTaskFilesForm, { action: async () => ({ ok: true, message: "" }), adoId: null, itemId: "RT-1", accept: ".md" }));

  it("has the paperclip that picks files and no separate Attach button", () => {
    assert.match(html, /attach-button/);
    assert.doesNotMatch(html, /type="submit"/);
    assert.doesNotMatch(html, />Attach</);
  });
});
