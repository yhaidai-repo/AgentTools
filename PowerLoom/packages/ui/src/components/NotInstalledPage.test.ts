import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NotInstalledPage } from "./NotInstalledPage";

describe("the not-installed page", () => {
  it("names the missing app and shows its install command with a copy button", () => {
    const command = "pwsh scripts/install.ps1 -Vaults 'D:/Vaults/work' -Apps management,mcp";
    const html = renderToStaticMarkup(createElement(NotInstalledPage, { app: "config", command }));

    assert.match(html, /<h1>Configuration is not installed<\/h1>/);
    assert.match(html, /-Apps management,mcp/);
    assert.match(html, /run this in PowerShell/);
    assert.match(html, /<button[^>]*>Copy<\/button>/);
  });
});
