import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { VaultChoice, VaultSelect } from "./VaultSelect";

const router = { push: () => undefined, replace: () => undefined, refresh: () => undefined, back: () => undefined, forward: () => undefined, prefetch: () => undefined };

function switcherOf(props: Parameters<typeof VaultSelect>[0]): string {
  return renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, createElement(VaultSelect, props)));
}

describe("VaultSelect", () => {
  it("is a menu button that shows the current vault and holds the Vaults dialog", () => {
    const html = switcherOf({ vaults: ["adoa", "work-projects"], current: "work-projects", dialog: createElement("p", null, "dialog body") });

    assert.match(html, /aria-haspopup="menu"/);
    assert.match(html, /aria-label="Vault"/);
    assert.match(html, /<span class="vault-name">work-projects<\/span>/);
    assert.match(html, /<dialog id="vaults-dialog"[^>]*><p>dialog body<\/p><\/dialog>/);
  });

  it("offers adding a vault when none is configured", () => {
    const html = switcherOf({ vaults: [], current: null, dialog: null });

    assert.match(html, /<span>Add vault<\/span>/);
  });
});

describe("a vault in the vault menu", () => {
  function choiceOf(vault: string, current: boolean): string {
    return renderToStaticMarkup(createElement(VaultChoice, { vault, current, onChoose: () => undefined }));
  }

  it("is named by its vault", () => {
    assert.match(choiceOf("adoa", false), /role="menuitem" aria-label="adoa"/);
  });

  it("keeps its name when it is the current vault and says so as the current item", () => {
    const html = choiceOf("adoa", true);

    assert.match(html, /aria-label="adoa"/);
    assert.match(html, /aria-current="true"/);
  });
});
