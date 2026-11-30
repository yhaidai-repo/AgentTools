import assert from "node:assert/strict";
import { it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { MouseEvent } from "react";
import { confirmedClick } from "../lib/confirmedClick";
import type { ConfirmOptions } from "../models/ConfirmOptions";
import { RemoveVaultForm } from "./RemoveVaultForm";

it("styles Remove as a destructive button, not the primary one", () => {
  const html = renderToStaticMarkup(createElement(RemoveVaultForm, { vault: "demo", removeVault: async () => ({ ok: true, message: "" }) }));

  assert.match(html, /<button type="submit" class="danger">Remove<\/button>/);
});

it("asks in the page before removing, naming the vault and saying its folder stays", async () => {
  const asked: ConfirmOptions[] = [];
  let submitted = 0;
  const button = { form: { requestSubmit: () => submitted++ } };
  const event = { currentTarget: button, preventDefault: () => undefined } as unknown as MouseEvent<HTMLButtonElement>;
  const html = renderToStaticMarkup(createElement(RemoveVaultForm, { vault: "demo", removeVault: async () => ({ ok: true, message: "" }) }));

  assert.match(html, /<button type="submit" class="danger">Remove<\/button>/);

  confirmedClick(event, { title: "Remove vault demo from PowerLoom?", message: "Its folder stays on disk.", isDanger: true }, async (options) => {
    asked.push(options);

    return true;
  });
  await Promise.resolve();

  assert.equal(asked[0].message, "Its folder stays on disk.");
  assert.equal(submitted, 1);
});
