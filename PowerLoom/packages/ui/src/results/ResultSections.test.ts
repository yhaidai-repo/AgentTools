import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BuildContent, PlanContent } from "@powerloom/db";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BuildSection } from "./BuildSection";
import { PlanSection } from "./PlanSection";

const build = {
  summary: "Built.",
  handOver: { state: "ready", itemId: null, verdict: "Checked with `node --check greet.js` and `npm test`.", prTitle: "Add `greet`" },
  branch: "b", repo: "r", baseBranch: "main", headSha: null, worktree: "w",
  plans: [{ id: "01-01", wave: 1, status: "done", tasksDone: 1, tasksTotal: 1, oneLiner: "Add `slugify(text)`", objective: "" }],
  verification: [{ phase: 1, status: "passed", score: null, truths: [{ truth: "**T-1** holds", status: "ok", evidence: "see `a.test.ts`" }] }],
  uat: [], checkpoints: [], deviations: [], commits: [], commands: {},
} as unknown as BuildContent;

const plan = {
  summary: "Plan.",
  checker: { verdict: "passed", issues: [] },
  plans: [{ id: "01-01", wave: 1, objective: "Write `slugify(text)`", tasks: [{ name: "Run `npm test`", type: "auto", status: "todo" }], requirements: [], dependsOn: [], tests: [] }],
  requirements: [], decisions: [], autoChoices: [], risks: [], assumptions: [],
} as unknown as PlanContent;

describe("a build version", () => {
  const html = renderToStaticMarkup(createElement(BuildSection, { build }));

  it("shows the hand-over verdict and the pull request title formatted", () => {
    assert.match(html, /Checked with <code>node --check greet\.js<\/code> and <code>npm test<\/code>/);
    assert.match(html, /Add <code>greet<\/code>/);
  });

  it("shows the plan table's and the verification table's cells formatted", () => {
    assert.match(html, /<td>Add <code>slugify\(text\)<\/code><\/td>/);
    assert.match(html, /<td><strong>T-1<\/strong> holds<\/td>/);
    assert.match(html, /<td>see <code>a\.test\.ts<\/code><\/td>/);
  });

  it("leaves no literal marks in what agents wrote", () => {
    assert.doesNotMatch(html, /`|\*\*/);
  });
});

describe("a plan version", () => {
  it("shows the objective and task names of its table formatted", () => {
    const html = renderToStaticMarkup(createElement(PlanSection, { plan }));

    assert.match(html, /<td>Write <code>slugify\(text\)<\/code><\/td>/);
    assert.match(html, /Run <code>npm test<\/code>/);
    assert.doesNotMatch(html, /`/);
  });
});

describe("a plan version stored with a nameless task", () => {
  it("shows a label instead of failing", () => {
    const stored = { ...plan, plans: [{ ...plan.plans[0], tasks: [{ name: null, type: "checkpoint:human-verify", status: "pending" }, { name: null, type: "auto", status: "pending" }] }] } as unknown as PlanContent;
    const html = renderToStaticMarkup(createElement(PlanSection, { plan: stored }));

    assert.match(html, /<li>Checkpoint: human verify /);
    assert.match(html, /<li>Task 2 /);
  });
});

describe("the mode line", () => {
  const mode = { level: "medium", reason: "two files, one `slugify` change" };

  it("shows the level and reason of a plan and of a build", () => {
    const planHtml = renderToStaticMarkup(createElement(PlanSection, { plan: { ...plan, mode } as unknown as PlanContent }));
    const buildHtml = renderToStaticMarkup(createElement(BuildSection, { build: { ...build, mode } as unknown as BuildContent }));

    assert.match(planHtml, /<strong>Mode:<\/strong> medium, two files, one <code>slugify<\/code> change<\/p>/);
    assert.match(buildHtml, /<strong>Mode:<\/strong> medium, two files, one <code>slugify<\/code> change<\/p>/);
  });

  it("appends the level it was raised from", () => {
    const html = renderToStaticMarkup(createElement(PlanSection, { plan: { ...plan, mode: { ...mode, level: "large", raisedFrom: "medium" } } as unknown as PlanContent }));

    assert.match(html, /<strong>Mode:<\/strong> large, two files, one <code>slugify<\/code> change \(raised from medium\)<\/p>/);
  });

  it("shows nothing for a plan or a build saved before modes", () => {
    const planHtml = renderToStaticMarkup(createElement(PlanSection, { plan }));
    const buildHtml = renderToStaticMarkup(createElement(BuildSection, { build }));

    assert.doesNotMatch(planHtml, /Mode:/);
    assert.doesNotMatch(buildHtml, /Mode:/);
  });
});
