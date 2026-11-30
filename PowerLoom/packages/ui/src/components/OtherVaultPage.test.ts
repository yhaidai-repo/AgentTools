import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { otherVaultOf } from "../lib/otherVaultOf";
import { OtherVaultPage } from "./OtherVaultPage";

const router = { push: () => undefined, replace: () => undefined, refresh: () => undefined, back: () => undefined, forward: () => undefined, prefetch: () => undefined };

function pageOf(props: Parameters<typeof OtherVaultPage>[0]): string {
  return renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, createElement(OtherVaultPage, props)));
}

describe("OtherVaultPage", () => {
  it("names the vault the item belongs to and offers to switch to it and open the item", () => {
    const html = pageOf({ title: "RUN-7385", vault: "work-projects", canSwitch: true, current: "demo", crumbs: [{ label: "Runs", href: "/runs" }, { label: "RUN-7385" }] });

    assert.match(html, /<h1>RUN-7385<\/h1>/);
    assert.match(html, /RUN-7385 belongs to vault <strong>work-projects<\/strong>\. You&#x27;re in vault <strong>demo<\/strong>/);
    assert.match(html, /<a href="\/runs">Runs<\/a>/);
    assert.match(html, /<button type="button" class="button">Switch to work-projects and open<\/button>/);
  });

  it("only says where the item is when its vault is no longer configured", () => {
    const html = pageOf({ title: "FX-209", vault: "old", canSwitch: false, current: "demo", crumbs: [{ label: "FX-209" }] });

    assert.match(html, /belongs to vault <strong>old<\/strong>/);
    assert.doesNotMatch(html, /<button/);
  });
});

describe("otherVaultOf", () => {
  it("is the owner's vault only when the item exists and is another vault's", () => {
    assert.equal(otherVaultOf("work-projects", "demo"), "work-projects");
    assert.equal(otherVaultOf("demo", "demo"), null);
    assert.equal(otherVaultOf(null, "demo"), null);
  });
});
