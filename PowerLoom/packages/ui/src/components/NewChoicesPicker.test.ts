import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NewChoicesPicker } from "./NewChoicesPicker";

const CHOICES = [
  { name: "devhub", title: "DevHub: agents run local app stacks, on this PC", kind: "host" },
  { name: "searxng", title: "SearXNG: web search for agents", kind: "option", installed: true },
];

function render(choices = CHOICES, selected: string[] = []): string {
  return renderToStaticMarkup(createElement(NewChoicesPicker, { choices, selected, onToggle: () => undefined }));
}

describe("the new choices beside Update", () => {
  it("shows nothing when the release has none, so the popup stays as it was", () => {
    assert.equal(render([]), "");
  });

  it("asks what to install and lists each choice by its title, with a box", () => {
    const html = render();

    assert.match(html, /New in this release: choose what to install/);
    assert.match(html, /DevHub: agents run local app stacks, on this PC/);
    assert.match(html, /SearXNG: web search for agents/);
    assert.equal(html.match(/type="checkbox"/g)?.length, 2);
  });

  it("leaves every box unticked when nothing is selected", () => {
    assert.doesNotMatch(render(), /checked/);
  });

  it("ticks the boxes of the names selected", () => {
    const html = render(CHOICES, ["searxng"]);

    assert.equal(html.match(/checked=""/g)?.length, 1);
    assert.match(html, /checked=""\/><span>SearXNG/);
  });
});
