import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PlannedCase } from "../autotest/models/PlannedCase";
import type { SaveTestCasesBody } from "./models/SaveTestCasesBody";
import { saveSuiteCases } from "./saveSuiteCases";
import { blockOf, reportOf, stateOf, taskWith } from "./suiteTestFixtures";
import { withSuite } from "./withSuite";

const deps = { powerloomUrl: "http://pl", docsVaultName: "personal" };
const context = { taskId: "TT-001", runId: 9, build: "abc123", date: "2026-12-05" };

function planned(overrides: Partial<PlannedCase>): PlannedCase {
  return { ref: "agent", title: "New case", criterion: "AC 1", steps: ["Open it"], data: "none", expected: "It opens", state: "planned", blockedBy: null, feature: "autotest", source: "PBI-5 AC 1", ...overrides };
}

// A fake API: records each body; a save answers CASE-010, CASE-011 ... for new cases and the given id for a named one.
function fakeApi(answer: (body: SaveTestCasesBody) => object = (body) => ({ ids: body.cases.map((draft, index) => draft.id ?? `CASE-0${10 + index}`), refused: [], refusedResults: [] })) {
  const bodies: SaveTestCasesBody[] = [];
  const fetcher = (async (_url: string, init: { body: string }) => {
    const body = JSON.parse(init.body) as SaveTestCasesBody;

    bodies.push(body);

    return new Response(JSON.stringify(answer(body)), { status: 200 });
  }) as unknown as typeof fetch;

  return { bodies, fetcher };
}

describe("saveSuiteCases in a build run", () => {
  it("saves a new case with its identity, then its result by the id the API answered", async () => {
    const { bodies, fetcher } = fakeApi();
    const report = reportOf({ cases: [planned({})], results: [{ case: "New case", criterion: "AC 1", verdict: "pass", observed: "ok", artifacts: [], bug: null }] });

    const saved = await saveSuiteCases(deps, report, stateOf(taskWith(null)), context, fetcher);

    assert.equal(bodies.length, 2);
    assert.equal(bodies[0].repo, "AgentTools-flow");
    assert.deepEqual([bodies[0].cases[0].id, bodies[0].cases[0].feature, bodies[0].cases[0].origin, bodies[0].cases[0].ran, bodies[0].cases[0].data], [null, "autotest", "agent", true, null]);
    assert.match(bodies[0].cases[0].identity ?? "", /^[0-9a-f]{12}$/);
    assert.deepEqual(bodies[1].results, [{ verdict: "pass", date: "2026-12-05", build: "abc123", runId: "RUN-9", bug: null, id: "CASE-010", identity: null }]);
    assert.deepEqual([saved.ids, saved.saved, saved.changes], [["AgentTools/CASE-010"], true, [{ kind: "added", id: "AgentTools/CASE-010", title: "New case", reason: null }]]);
  });

  it("keeps the same identity when the commit is retried", async () => {
    const first = fakeApi();
    const second = fakeApi();
    const report = reportOf({ cases: [planned({})] });

    await saveSuiteCases(deps, report, stateOf(taskWith(null)), context, first.fetcher);
    await saveSuiteCases(deps, report, stateOf(taskWith(null)), context, second.fetcher);

    assert.equal(first.bodies[0].cases[0].identity, second.bodies[0].cases[0].identity);
  });

  it("saves a case adopted from an ADO test case as origin ado with its TC id in the source, and a case that did not run as a Draft", async () => {
    const { bodies, fetcher } = fakeApi();
    const report = reportOf({ cases: [planned({ ref: "TC-1234", source: "PBI-5 AC 2" })] });

    await saveSuiteCases(deps, report, stateOf(taskWith(null)), context, fetcher);

    assert.deepEqual([bodies[0].cases[0].origin, bodies[0].cases[0].source, bodies[0].cases[0].ran], ["ado", "PBI-5 AC 2; TC-1234", false]);
    assert.equal(bodies.length, 1);
  });

  it("sends a saved case by its id with the version read and the change's reason", async () => {
    const { bodies, fetcher } = fakeApi();
    const state = stateOf(taskWith(null));
    const saved = state.files[0].cases[0];
    const report = reportOf({ cases: [planned({ ref: "CASE-001", title: "Open the list", criterion: "The list opens", expected: "the list shows, with 3 tabs", steps: ["Open Reviews", "Click Test cases"], source: null, changeReason: "a third tab" })] });

    const answer = await saveSuiteCases(deps, report, state, context, fetcher);

    assert.deepEqual([bodies[0].cases[0].id, bodies[0].cases[0].basedOn, bodies[0].cases[0].changeReason, bodies[0].cases[0].source], ["CASE-001", saved.version, "a third tab", saved.source]);
    assert.deepEqual(answer.changes, [{ kind: "changed", id: "AgentTools/CASE-001", title: "Open the list", reason: "a third tab" }]);
  });

  it("names a new feature's notes only when the block's notes exist and the feature has no note yet", async () => {
    const { bodies, fetcher } = fakeApi();
    const state = { ...stateOf(taskWith(blockOf({ mode: "build", notes: ["a.md"] }))), notesFound: ["a.md"] };
    const report = reportOf({ cases: [planned({ feature: "brand-new" }), planned({ title: "Other", criterion: "AC 9" })] });

    await saveSuiteCases(deps, report, state, context, fetcher);

    assert.deepEqual(bodies[0].cases.map((draft) => draft.featureNotes), [["a.md"], null]);
  });

  it("reports a refused case and keeps the others saved", async () => {
    const { fetcher } = fakeApi((body) => ({ ids: body.cases.map((_, index) => (index === 0 ? null : "CASE-011")), refused: [{ index: 0, reason: "a case needs its title" }], refusedResults: [] }));
    const report = reportOf({ cases: [planned({}), planned({ title: "Second", criterion: "AC 2" })] });

    const saved = await saveSuiteCases(deps, report, stateOf(taskWith(null)), context, fetcher);

    assert.deepEqual(saved.ids, [null, "AgentTools/CASE-011"]);
    assert.equal(saved.saved, false);
    assert.match(saved.problem ?? "", /"New case": a case needs its title/);
    assert.deepEqual(saved.changes.map((change) => change.kind), ["added", "refused"]);
  });

  it("reports a save the API refuses as a whole, and still gives the report its cases", async () => {
    const fetcher = (async () => new Response(JSON.stringify({ title: "Busy", detail: "the note is busy" }), { status: 409 })) as unknown as typeof fetch;

    const saved = await saveSuiteCases(deps, reportOf({ cases: [planned({})] }), stateOf(taskWith(null)), context, fetcher);

    assert.equal(saved.saved, false);
    assert.match(saved.problem ?? "", /took no case: the note is busy/);
    assert.deepEqual(saved.ids, [null]);
  });

  it("refuses a case that names no feature before it posts anything", async () => {
    const { bodies, fetcher } = fakeApi();

    const saved = await saveSuiteCases(deps, reportOf({ cases: [planned({ feature: null })] }), stateOf(taskWith(null)), context, fetcher);

    assert.deepEqual(bodies, []);
    assert.match(saved.problem ?? "", /names no feature/);
  });

  it("sends 50 cases at most in a call", async () => {
    const { bodies, fetcher } = fakeApi();
    const cases = Array.from({ length: 51 }, (_, index) => planned({ title: `Case ${index}`, criterion: `AC ${index}` }));

    await saveSuiteCases(deps, reportOf({ cases }), stateOf(taskWith(null)), context, fetcher);

    assert.deepEqual(bodies.map((body) => body.cases.length), [50, 1]);
  });

  it("asks a run with several repos for each case's repo", async () => {
    const { bodies, fetcher } = fakeApi();
    const state = stateOf(taskWith(null), ["AgentTools-flow", "Other"]);

    const saved = await saveSuiteCases(deps, reportOf({ cases: [planned({ repo: "Other" }), planned({ title: "No repo", criterion: "AC 3" })] }), state, context, fetcher);

    assert.deepEqual(bodies.map((body) => body.repo), ["Other"]);
    assert.match(saved.problem ?? "", /"No repo": the case names no repo/);
  });
});

describe("saveSuiteCases in a regression", () => {
  const task = taskWith(blockOf({ mode: "regression" }));

  it("sends results only, by the saved case's id, and changes no case", async () => {
    const { bodies, fetcher } = fakeApi();
    const report = reportOf({ cases: [planned({ ref: "CASE-001", title: "Open the list", feature: null, source: null }), planned({ ref: "AgentTools/CASE-4", title: "Filter by status", feature: null })], results: [
      { case: "Open the list", criterion: "c", verdict: "pass", observed: "ok", artifacts: [], bug: null },
      { case: "Filter by status", criterion: "c", verdict: "fail", observed: "bad", artifacts: [], bug: "B-7" },
    ] });

    const saved = await saveSuiteCases(deps, report, stateOf(task), context, fetcher);

    assert.equal(bodies.length, 1);
    assert.deepEqual(bodies[0].cases, []);
    assert.deepEqual(bodies[0].results.map((result) => [result.id, result.verdict, result.bug]), [["CASE-001", "pass", null], ["CASE-004", "fail", "B-7"]]);
    assert.deepEqual([saved.ids, saved.saved, saved.changes], [["AgentTools/CASE-001", "AgentTools/CASE-004"], true, []]);
  });

  it("fills the report's cases with their suite id, feature and the mode", async () => {
    const state = stateOf(task);
    const report = reportOf({ cases: [planned({ ref: "CASE-001", title: "Open the list", feature: null })] });
    const saved = await saveSuiteCases(deps, report, state, context, fakeApi().fetcher);

    const stored = withSuite(report, saved, state, "abc123");

    assert.deepEqual([stored.mode, stored.cases[0].suiteId, stored.cases[0].feature, stored.suiteSaved, stored.suite?.skippedDrafts], ["regression", "AgentTools/CASE-001", "autotest", true, 1]);
  });
});
