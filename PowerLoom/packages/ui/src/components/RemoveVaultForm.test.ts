import assert from "node:assert/strict";
import { it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RemoveVaultForm } from "./RemoveVaultForm";

it("styles Remove as a destructive button, not the primary one", () => {
  const html = renderToStaticMarkup(createElement(RemoveVaultForm, { vault: "demo", removeVault: async () => ({ ok: true, message: "" }) }));

  assert.match(html, /<button type="submit" class="danger">Remove<\/button>/);
});
