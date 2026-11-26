import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NoVault } from "./NoVault";

Object.assign(globalThis, { React });

const original = process.env.CONFIG_URL;

afterEach(() => {
  if (original === undefined) {
    delete process.env.CONFIG_URL;
  } else {
    process.env.CONFIG_URL = original;
  }
});

describe("Flow's page without a vault", () => {
  it("links to Configuration's settings while Configuration is installed", () => {
    process.env.CONFIG_URL = "http://127.0.0.1:3130";

    assert.match(renderToStaticMarkup(createElement(NoVault, { title: "Flows" })), /href="http:\/\/127\.0\.0\.1:3130\/settings"/);
  });

  it("links to Flow's not-installed page when CONFIG_URL is empty", () => {
    process.env.CONFIG_URL = "";

    assert.match(renderToStaticMarkup(createElement(NoVault, { title: "Flows" })), /href="\/not-installed\/config"/);
  });
});
