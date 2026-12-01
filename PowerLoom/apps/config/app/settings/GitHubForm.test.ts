import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { GitHubValues } from "@/models/GitHubValues";
import { GitHubForm } from "./GitHubForm";

function render(changes: Partial<GitHubValues>): string {
  const previous = Reflect.get(globalThis, "React");

  Reflect.set(globalThis, "React", React);

  try {
    return renderToStaticMarkup(createElement(GitHubForm, { values: { enabled: false, owner: "", login: "", hasToken: false, ...changes } }));
  } finally {
    if (previous === undefined) {
      Reflect.deleteProperty(globalThis, "React");
    } else {
      Reflect.set(globalThis, "React", previous);
    }
  }
}

it("has the head switch and no pill or Connect button, whatever the connection state", () => {
  for (const html of [render({}), render({ enabled: true, hasToken: true, login: "pat" })]) {
    assert.match(html, /class="head-switch"/);
    assert.match(html, /name="enabled"/);
    assert.doesNotMatch(html, /connection-badge/);
    assert.doesNotMatch(html, />Connect</);
  }
});

it("shows the fields and Test and Save while no token is saved", () => {
  const html = render({});

  assert.match(html, /name="token"/);
  assert.match(html, /Test GitHub/);
  assert.match(html, />Save</);
  assert.doesNotMatch(html, /Fetch repos now/);
});

it("shows the login in the token hint once a token is saved, and offers Fetch repos now while on", () => {
  const html = render({ enabled: true, hasToken: true, login: "pat" });

  assert.match(html, /signed in as pat/);
  assert.match(html, /Fetch repos now/);
  assert.match(html, /checked=""/);
});
