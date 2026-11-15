import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WaitingFor } from "./WaitingFor";

Object.assign(globalThis, { React });

const idle = { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] };
const waiting = { ...idle, waitingForItemId: "Q-39500-001" };

function html(view: Parameters<typeof WaitingFor>[0]["view"]): string {
  return renderToStaticMarkup(createElement(WaitingFor, { view }));
}

describe("WaitingFor on an execution's card", () => {
  it("names the item the execution waits on with its title, linked to it", () => {
    const shown = html({ status: "running", attention: waiting, waitingTitle: "Which payer is meant?" });

    assert.match(shown, /href="\/tasks\/Q-39500-001"[^>]*>Q-39500-001 Which payer is meant\?</);
    assert.match(shown, /exec-gate beside/);
  });

  it("shows the id alone while the title is unknown", () => {
    assert.match(html({ status: "running", attention: waiting, waitingTitle: null }), />Q-39500-001</);
  });

  it("shows nothing while an agent can go on, while it waits for no one, or once it is over", () => {
    assert.equal(html({ status: "running", attention: { ...waiting, startable: true } }), "");
    assert.equal(html({ status: "running", attention: idle }), "");
    assert.equal(html({ status: "done", attention: waiting }), "");
  });
});
