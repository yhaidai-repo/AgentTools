import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import type { PbiPageTab } from "@powerloom/core/src/models/PbiPageTab";
import { PbiPageView } from "./PbiPageView";
import { ACTIONS, PARTS, hrefsOf, pageDataOf } from "./pbiPageFixture";

Object.assign(globalThis, { React });

const router = { push: () => undefined, replace: () => undefined, refresh: () => undefined, back: () => undefined, forward: () => undefined, prefetch: () => undefined };

interface RenderOptions {
  tab?: PbiPageTab;
  root?: string;
  ado?: null;
  agentsSide?: ReactNode;
  parentId?: number | null;
  workBranch?: string | null;
}

function render({ tab = "agents", root = "/web", agentsSide, ...data }: RenderOptions = {}): string {
  const props = {
    data: pageDataOf(data),
    tab,
    chosen: undefined,
    problem: undefined,
    hrefs: hrefsOf(root),
    actions: ACTIONS,
    parts: { ...PARTS, agentsSide },
    skillCatalog: [],
    agents: [],
    loadResult: async () => null,
    loadContextSize: async () => ({ chars: 0, tokens: 0, parts: [] }),
  };

  return renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, createElement(PbiPageView, props)));
}

const CONTROLS = [/Start refinement/, /More actions/, /Save repos/, /Save skills/, /Save branch/, /Questions and tasks/, /Runs/];

describe("the shared PBI page", () => {
  it("gives both apps the same tabs and controls and differs only in link targets and the app's own panels", () => {
    const web = render({ root: "/web" });
    const flow = render({ root: "http://flow", agentsSide: createElement("section", { className: "panel" }, "Executions panel") });

    for (const control of CONTROLS) {
      assert.match(web, control);
      assert.match(flow, control);
    }

    assert.match(web, /href="\/web\/pbis\/7\?tab=ado"/);
    assert.match(flow, /href="http:\/\/flow\/pbis\/7\?tab=ado"/);
    assert.doesNotMatch(web, /Executions panel/);
    assert.match(flow, /Executions panel/);
    assert.equal(web.replaceAll("/web", "").replace(/\s+/g, " "), flow.replaceAll("http://flow", "").replace("<section class=\"panel\">Executions panel</section>", "").replace(/\s+/g, " "));
  });

  it("names the second tab Details without Azure DevOps", () => {
    assert.match(render(), />Azure DevOps</);
    assert.match(render({ ado: null }), />Details</);
  });

  it("offers Work branch under Repos, anchored for links", () => {
    const html = render();

    assert.match(html, /id="repos"/);
    assert.match(html, /id="branch"/);
    assert.match(html, /id="skills"/);
    assert.ok(html.indexOf('id="repos"') < html.indexOf('id="branch"'));
    assert.match(html, /Not set: planning names it on first use\./);
  });

  it("shows the saved branch instead of the not-set line", () => {
    const html = render({ workBranch: "feature/7-order-archive" });

    assert.doesNotMatch(html, /Not set: planning names it/);
    assert.match(html, /value="feature\/7-order-archive"/);
  });

  it("gives the Notes tab the loaded text in its form", () => {
    const html = render({ tab: "notes" });

    assert.match(html, /Save notes/);
    assert.match(html, />My own notes</);
    assert.doesNotMatch(html, /Questions and tasks/);
  });
});
