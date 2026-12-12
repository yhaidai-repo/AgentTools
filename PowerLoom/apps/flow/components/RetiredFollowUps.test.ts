import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RetiredFollowUps } from "./RetiredFollowUps";

Object.assign(globalThis, { React });

describe("the follow-ups an execution replaced", () => {
  it("lists each with its id and title", () => {
    const html = renderToStaticMarkup(createElement(RetiredFollowUps, { followUps: [{ id: "RT-7-002", title: "Refine with the answers" }] }));

    assert.match(html, /Replaced by this execution&#x27;s steps/);
    assert.match(html, /RT-7-002/);
    assert.match(html, /Refine with the answers/);
  });

  it("shows nothing without any", () => {
    assert.equal(renderToStaticMarkup(createElement(RetiredFollowUps, { followUps: [] })), "");
    assert.equal(renderToStaticMarkup(createElement(RetiredFollowUps, { followUps: undefined })), "");
  });
});
