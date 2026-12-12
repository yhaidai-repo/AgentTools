import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RunOutputsView } from "@powerloom/core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RunOutputs } from "./RunOutputs";

const HREFS = { run: (id: number) => `/runs/${id}`, task: () => "/tasks/XT-1", pbi: () => "/pbis/1" };
const OUTPUTS = { pbi: { adoId: 41776, vault: "work-projects", vaultPath: "pbi/PBI-26272/PBI-41776.md" }, refinementVersion: null, items: [], notes: ["x.md"], recordingFiles: 0 } as unknown as RunOutputsView;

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

describe("RunOutputs' recordings", () => {
  const RECORDED = { ...OUTPUTS, pbi: null, notes: ["x.md"], recordingFiles: 2 } as unknown as RunOutputsView;

  it("shows one row that links to the Recordings panel, before the notes", () => {
    const html = renderToStaticMarkup(createElement(RunOutputs, { outputs: RECORDED, hrefs: HREFS }));

    assert.match(html, /<a href="#recordings">Recordings \(2 files\)<\/a>/);
    assert.ok(html.indexOf("Recordings (") < html.indexOf("x.md"));
  });

  it("is not empty when the recordings are all the run made", () => {
    const recordingsOnly = { ...RECORDED, notes: [], recordingFiles: 1 } as unknown as RunOutputsView;
    const html = renderToStaticMarkup(createElement(RunOutputs, { outputs: recordingsOnly, hrefs: HREFS }));

    assert.doesNotMatch(html, /None\./);
    assert.match(html, /Recordings \(1 file\)/);
  });
});
