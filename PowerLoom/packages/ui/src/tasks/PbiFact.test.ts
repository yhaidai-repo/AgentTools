import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { TaskHrefs } from "../models/TaskHrefs";
import { PbiFact } from "./ItemHeader";

const hrefs = { pbi: (adoId: number) => `/pbis/${adoId}` } as unknown as TaskHrefs;
const html = (pbi: { adoId: number; title: string; adoUrl: string | null } | null) => renderToStaticMarkup(createElement(PbiFact, { pbiId: 39263, pbi, hrefs }));

describe("PbiFact", () => {
  it("links the PBI, marks its Azure DevOps page and shows its title", () => {
    const shown = html({ adoId: 39263, title: "Make rule runs keep up", adoUrl: "https://dev.example.test/Proj/_workitems/edit/39263" });

    assert.match(shown, /href="\/pbis\/39263"[^>]*>PBI-39263</);
    assert.match(shown, /class="ado-tag"[^>]*href="https:\/\/dev\.example\.test\/Proj\/_workitems\/edit\/39263"|href="https:\/\/dev\.example\.test\/Proj\/_workitems\/edit\/39263"[^>]*class="ado-tag"/);
    assert.match(shown, /<span class="fact-note" title="Make rule runs keep up">Make rule runs keep up<\/span>/);
  });

  it("has no ADO mark for a PBI made in PowerLoom, only its number and title", () => {
    const shown = html({ adoId: 9000001, title: "Local idea", adoUrl: null });

    assert.doesNotMatch(shown, /ado-tag/);
    assert.match(shown, /Local idea/);
  });

  it("shows just the number when the PBI row could not be read", () => {
    const shown = html(null);

    assert.match(shown, /PBI-39263/);
    assert.doesNotMatch(shown, /ado-tag|fact-note/);
  });
});
