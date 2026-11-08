import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppLinks } from "./AppLinks";
import { VaultsDialog } from "./VaultsDialog";

function links(props: Parameters<typeof AppLinks>[0]): string {
  return renderToStaticMarkup(createElement(AppLinks, props));
}

describe("the links to the other apps", () => {
  it("shows a link for every address given", () => {
    const html = links({ managementUrl: "http://127.0.0.1:3100", flowUrl: "http://127.0.0.1:3120", configUrl: "http://127.0.0.1:3130" });

    assert.match(html, /Management ↗/);
    assert.match(html, /Flow ↗/);
    assert.match(html, /href="http:\/\/127\.0\.0\.1:3130\/settings"/);
  });

  it("hides the link of an app that is not installed (its address is empty)", () => {
    const html = links({ managementUrl: "", flowUrl: "http://127.0.0.1:3120", configUrl: "" });

    assert.doesNotMatch(html, /Management/);
    assert.doesNotMatch(html, /Configuration/);
    assert.match(html, /Flow ↗/);
  });

  it("shows no link at all when no other app is installed", () => {
    assert.equal(links({ managementUrl: "", flowUrl: "", configUrl: "" }), "");
  });
});

describe("the vaults dialog", () => {
  it("links to Configuration to add or remove vaults when it is installed", () => {
    const html = renderToStaticMarkup(createElement(VaultsDialog, { vaults: ["a"], configUrl: "http://127.0.0.1:3130" }));

    assert.match(html, /href="http:\/\/127\.0\.0\.1:3130\/settings"/);
  });

  it("offers no link to Configuration when it is not installed", () => {
    const html = renderToStaticMarkup(createElement(VaultsDialog, { vaults: ["a"], configUrl: "" }));

    assert.doesNotMatch(html, /Configuration/);
    assert.doesNotMatch(html, /href="\/settings"/);
  });
});
