import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReplacedEditsList } from "./ReplacedEditsList";

const EDITS = [
  { label: "Coordinator prompt", kept: "saved in history", href: "/agents/coordinator/config", at: "2026-11-30T08:00:00Z" },
  { label: "skill powerloom-coordination", kept: "saved as a revision", href: "/skills/powerloom-coordination", at: "2026-11-30T08:00:01Z" },
];

function render(managementUrl: string): string {
  return renderToStaticMarkup(createElement(ReplacedEditsList, { edits: EDITS, managementUrl }));
}

describe("the edits a deploy replaced", () => {
  it("lists each edit with where its old version is kept, linking to that page", () => {
    const html = render("");

    assert.match(html, /Replaced your edit of:/);
    assert.match(html, /<a href="\/agents\/coordinator\/config">Coordinator prompt<\/a> \(saved in history\)/);
    assert.match(html, /<a href="\/skills\/powerloom-coordination">skill powerloom-coordination<\/a> \(saved as a revision\)/);
  });

  it("links into the Management app from another app", () => {
    assert.match(render("http://127.0.0.1:3100"), /<a href="http:\/\/127\.0\.0\.1:3100\/agents\/coordinator\/config">/);
  });
});
