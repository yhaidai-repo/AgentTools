import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RepoSetup } from "@powerloom/core";
import type { PlanContent } from "@powerloom/db";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkoutFacts, coverageNotes, type CheckoutFacts } from "./planCoverage";

const NO_SETUP: RepoSetup = { restore: null, siblings: [], areas: [], checks: [] };
const SIGNALS = { name: "Signals", folder: "Signals", restore: "Signals/PVS.Signals.sln", build: "cd Signals && dotnet build PVS.Signals.sln", test: "cd Signals && dotnet test PVS.Signals.sln" };
const commands = { build: "dotnet build PVS.Internal.sln", test: null };

function planChanging(...files: string[]): PlanContent {
  const task = { name: "t", type: "auto", files, done: "", status: "pending" };

  return { plans: [{ id: "01-01", tasks: [task] }] } as unknown as PlanContent;
}

const ownSolution = (folder: string) => (folder === "Signals" ? ["PVS.Signals.sln"] : []);
const facts = (listed: string[] = []): CheckoutFacts => ({ solutionsIn: ownSolution, isInRootSolution: (folder) => listed.includes(folder) });

describe("coverageNotes (KI-020)", () => {
  it("reports a folder with a solution of its own that the repo's commands name no area for, with the fix", () => {
    const notes = coverageNotes(planChanging("Signals/Rules/Fall.ts", "Patients/src/App.cs"), "PVS.Internal", NO_SETUP, commands, facts());

    assert.equal(notes.length, 1);
    assert.match(notes[0], /files under Signals\/, which has a solution of its own \(PVS\.Signals\.sln\)/);
    assert.match(notes[0], /name no area for it \(they build with `dotnet build PVS\.Internal\.sln`\)/);
    assert.match(notes[0], /repo_saveCommands \(folder Signals, restore Signals\/PVS\.Signals\.sln/);
  });

  it("reports nothing when the plan's folder is an area with commands, or has no solution of its own", () => {
    assert.deepEqual(coverageNotes(planChanging("Signals/Rules/Fall.ts"), "PVS.Internal", { ...NO_SETUP, areas: [SIGNALS] }, commands, facts()), []);
    assert.deepEqual(coverageNotes(planChanging("Patients/src/App.cs", "README.md"), "PVS.Internal", NO_SETUP, commands, facts()), []);
  });

  it("reports an area without a build or test command, and a repo without any build command", () => {
    const bare = { ...SIGNALS, build: null, test: null };

    assert.match(coverageNotes(planChanging("Signals/x.ts"), "PVS.Internal", { ...NO_SETUP, areas: [bare] }, commands, facts())[0], /The area Signals \(Signals\/\) of PVS\.Internal has no build or test command/);
    assert.match(coverageNotes(planChanging("src/x.ts"), "Shop", NO_SETUP, { build: null, test: null }, { solutionsIn: () => [], isInRootSolution: () => false })[0], /Shop has no build command configured/);
    assert.deepEqual(coverageNotes(planChanging("Signals/x.ts"), "PVS.Internal", { ...NO_SETUP, areas: [SIGNALS] }, { build: null, test: null }, facts()), []);
  });

  it("takes a folder as covered when the repo's restore target or a root command already names it, or a root solution lists its projects (no false gap)", () => {
    const plan = planChanging("Signals/Rules/Fall.ts");

    assert.deepEqual(coverageNotes(plan, "PVS.Internal", { ...NO_SETUP, restore: "Signals/PVS.Signals.sln" }, commands, facts()), []);
    assert.deepEqual(coverageNotes(plan, "PVS.Internal", NO_SETUP, { build: "cd Signals && dotnet build PVS.Signals.sln", test: null }, facts()), []);
    assert.deepEqual(coverageNotes(plan, "PVS.Internal", NO_SETUP, { build: "dotnet build Signals/PVS.Signals.sln", test: null }, facts()), []);
    assert.deepEqual(coverageNotes(plan, "PVS.Internal", NO_SETUP, commands, facts(["Signals"])), []);
  });

  it("reads a checkout: a folder's own solutions, and whether a root solution lists the folder's projects (either slash)", () => {
    const root = mkdtempSync(join(tmpdir(), "coverage-"));

    mkdirSync(join(root, "Signals"));
    writeFileSync(join(root, "Signals", "PVS.Signals.sln"), "");
    writeFileSync(join(root, "PVS.Internal.sln"), ['Project("{X}") = "App", "Patients\\src\\App.csproj", "{1}"', 'Project("{X}") = "Q", "Shared/Q/Q.csproj", "{2}"'].join("\n"));

    const facts = checkoutFacts(root);

    assert.deepEqual(facts.solutionsIn("Signals"), ["PVS.Signals.sln"]);
    assert.deepEqual(facts.solutionsIn("Missing"), []);
    assert.equal(facts.isInRootSolution("Patients"), true);
    assert.equal(facts.isInRootSolution("Shared"), true);
    assert.equal(facts.isInRootSolution("Signals"), false);
  });
});
