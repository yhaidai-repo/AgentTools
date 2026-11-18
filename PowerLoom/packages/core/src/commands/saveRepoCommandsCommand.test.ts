import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { config, repo } from "@powerloom/db";
import type { CommandContext } from "../models/CommandContext";
import { runCommand } from "./runCommand";
import { saveRepoCommandsCommand } from "./saveRepoCommandsCommand";

// The repo table answers the catalogue rows given; the config table is one key → value map.
function fakeDb(repos: { name: string; excluded?: boolean }[], store: Map<string, unknown>) {
  const rowsOf = (table: unknown) => (table === repo ? repos.filter((row) => !row.excluded) : [...store.entries()].map(([key, value]) => ({ key, value })));

  return {
    select: () => ({ from: (table: unknown) => ({ where: () => Object.assign(Promise.resolve(rowsOf(table)), { orderBy: async () => rowsOf(table) }) }) }),
    insert: () => ({ values: (row: { key: string; value: unknown }) => ({ onConflictDoUpdate: async () => { store.set(row.key, row.value); } }) }),
  };
}

function contextOf(repos: { name: string; excluded?: boolean }[], store: Map<string, unknown>): CommandContext {
  return { db: fakeDb(repos, store) } as unknown as CommandContext;
}

describe("repo.saveCommands", () => {
  it("saves under the catalogue's spelling of the name and answers the saved commands", async () => {
    const store = new Map<string, unknown>();
    const input = { vault: "docs", repo: "shop-api", build: " dotnet build Shop.sln ", test: "" };

    const result = await runCommand(saveRepoCommandsCommand, contextOf([{ name: "Shop-API" }], store), input);

    assert.deepEqual(result, { ok: true, value: { repo: "Shop-API", build: "dotnet build Shop.sln", test: null, restore: null, siblings: [], areas: [], checks: [] } });
    assert.deepEqual(store.get("vault:docs:repoCommands"), { repos: { "Shop-API": { build: "dotnet build Shop.sln" } } });
  });

  it("refuses a repo the catalogue doesn't list", async () => {
    const result = await runCommand(saveRepoCommandsCommand, contextOf([], new Map()), { vault: "docs", repo: "Nowhere", build: "make", test: "" });

    assert.equal(result.ok, false);
    assert.match(result.ok ? "" : result.error, /No repo Nowhere/);
  });

  it("saves the checks, keeps them when a later save leaves them out, and clears them with []", async () => {
    const store = new Map<string, unknown>();
    const context = contextOf([{ name: "Shop" }], store);
    const checks = [{ name: "types", command: "tsc --noEmit" }];
    const save = (extra: object) => runCommand(saveRepoCommandsCommand, context, { vault: "docs", repo: "Shop", build: "make", test: "", ...extra });

    await save({ checks });

    assert.deepEqual(await save({}), { ok: true, value: { repo: "Shop", build: "make", test: null, restore: null, siblings: [], areas: [], checks } });
    assert.deepEqual(await save({ checks: [] }), { ok: true, value: { repo: "Shop", build: "make", test: null, restore: null, siblings: [], areas: [], checks: [] } });
  });

  it("refuses a compound check command before touching the settings", async () => {
    const store = new Map<string, unknown>();
    const result = await runCommand(saveRepoCommandsCommand, contextOf([{ name: "Shop" }], store), { vault: "docs", repo: "Shop", build: "", test: "", checks: [{ name: "a", command: "tsc; eslint" }] });

    assert.equal(result.ok, false);
    assert.equal(store.size, 0);
  });

  it("refuses a compound command before touching the settings", async () => {
    const store = new Map<string, unknown>();
    const result = await runCommand(saveRepoCommandsCommand, contextOf([{ name: "Shop" }], store), { vault: "docs", repo: "Shop", build: "dotnet build && dotnet test", test: "" });

    assert.equal(result.ok, false);
    assert.match(result.ok ? "" : result.error, /compound/);
    assert.equal(store.size, 0);
  });

  describe("the sandbox setup (KI-020)", () => {
    const catalogue = [{ name: "PVS.Internal" }, { name: "PVS.Shared" }, { name: "Old", excluded: true }];
    const area = { name: "Signals", folder: "Signals", restore: "Signals/PVS.Signals.sln", build: "cd Signals && dotnet build PVS.Signals.sln", test: "cd Signals && dotnet test PVS.Signals.sln" };

    it("saves the restore target, the sibling repos by their catalogue names and the areas, and answers them", async () => {
      const store = new Map<string, unknown>();
      const input = { vault: "docs", repo: "pvs.internal", build: "dotnet build PVS.Internal.sln", test: "", restore: "Patients/PVS.Internal.Patients.slnx", siblings: ["pvs.shared"], areas: [area] };

      const result = await runCommand(saveRepoCommandsCommand, contextOf(catalogue, store), input);

      assert.equal(result.ok, true);
      assert.deepEqual(store.get("vault:docs:repoCommands"), { repos: { "PVS.Internal": { build: "dotnet build PVS.Internal.sln", restore: "Patients/PVS.Internal.Patients.slnx", siblings: ["PVS.Shared"], areas: [area] } } });
    });

    it("keeps the setup it had when the call leaves its parts out, and clears a part given empty", async () => {
      const store = new Map<string, unknown>([["vault:docs:repoCommands", { repos: { "PVS.Internal": { build: "make", restore: "a.sln", siblings: ["PVS.Shared"], areas: [area] } } }]]);

      await runCommand(saveRepoCommandsCommand, contextOf(catalogue, store), { vault: "docs", repo: "PVS.Internal", build: "make all", test: "" });

      assert.deepEqual(store.get("vault:docs:repoCommands"), { repos: { "PVS.Internal": { build: "make all", restore: "a.sln", siblings: ["PVS.Shared"], areas: [area] } } });

      await runCommand(saveRepoCommandsCommand, contextOf(catalogue, store), { vault: "docs", repo: "PVS.Internal", build: "make all", test: "", restore: "", siblings: [], areas: [] });

      assert.deepEqual(store.get("vault:docs:repoCommands"), { repos: { "PVS.Internal": { build: "make all" } } });
    });

    it("refuses a sibling that is not an enabled catalogue repo, the repo itself, and paths outside the repo, saving nothing", async () => {
      const store = new Map<string, unknown>();
      const save = (extra: object) => runCommand(saveRepoCommandsCommand, contextOf(catalogue, store), { vault: "docs", repo: "PVS.Internal", build: "", test: "", ...extra });

      assert.match(JSON.stringify(await save({ siblings: ["Nowhere"] })), /No enabled repo Nowhere/);
      assert.match(JSON.stringify(await save({ siblings: ["Old"] })), /No enabled repo Old/);
      assert.match(JSON.stringify(await save({ siblings: ["pvs.internal"] })), /cannot be its own sibling/);
      assert.match(JSON.stringify(await save({ restore: "../Other/x.sln" })), /must be a path inside the repo/);
      assert.match(JSON.stringify(await save({ areas: [{ ...area, folder: "/etc" }] })), /must be a path inside the repo/);
      assert.match(JSON.stringify(await save({ areas: [{ ...area, build: "dotnet build && dotnet test" }] })), /compound/);
      assert.equal(store.size, 0);
    });
  });
});
