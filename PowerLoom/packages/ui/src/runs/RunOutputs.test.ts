import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RunOutputsView } from "@powerloom/core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RunOutputs } from "./RunOutputs";

const HREFS = { run: (id: number) => `/runs/${id}`, task: () => "/tasks/XT-1", pbi: () => "/pbis/1" };
const OUTPUTS = { pbi: { adoId: 41776, vault: "work-projects", vaultPath: "pbi/PBI-26272/PBI-41776.md" }, refinementVersion: null, items: [], notes: ["x.md"] } as unknown as RunOutputsView;

describe("RunOutputs' PBI note", () => {
  it("shows only the note's label when the app cannot open it, with the path on hover", () => {
    const html = renderToStaticMarkup(createElement(RunOutputs, { outputs: OUTPUTS, hrefs: HREFS }));

    assert.match(html, /<span title="pbi\/PBI-26272\/PBI-41776\.md">PBI-41776 note<\/span>/);
    assert.doesNotMatch(html, /\(pbi\//);
  });

  it("links the label when the app can open the note", () => {
    const html = renderToStaticMarkup(createElement(RunOutputs, { outputs: OUTPUTS, hrefs: HREFS, noteHref: () => "obsidian://open" }));

    assert.match(html, /<a href="obsidian:\/\/open">PBI-41776 note<\/a>/);
  });
});
