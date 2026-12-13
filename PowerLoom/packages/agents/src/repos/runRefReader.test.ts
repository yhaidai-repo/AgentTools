import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { RepoRef, RepoRefReader } from "@agenttools/runtime";
import type { RepoAccess } from "../models/RepoAccess";
import type { TaskContext } from "../models/TaskContext";
import { runRefReader } from "./runRefReader";

const APP: RepoRef = { name: "app", remoteUrl: "https://x/_git/app", defaultBranch: "main" };
type Hooks = { pcBranch?: (repo: string, branch: string) => Promise<string | null> };

const SHARED = { shared: true } as unknown as RepoRefReader;

function contextWith(isGranted: boolean, fetched: string[]): { context: TaskContext; hooks: Hooks[] } {
  const hooks: Hooks[] = [];
  const agent = { capabilities: { integrations: { readPcCheckouts: isGranted } } } as unknown as AgentDefinition;
  const snapshots = { fetchPcBranch: async (_repo: RepoRef, gitDir: string, branch: string) => { fetched.push(`${gitDir}:${branch}`); return "abc123"; } };
  const repoCache = { refs: SHARED, refsWith: (extra: Hooks) => { hooks.push(extra); return {} as RepoRefReader; }, snapshots };

  return { context: { deps: { repoCache, pcCheckouts: null }, agent } as unknown as TaskContext, hooks };
}

const ACCESS: RepoAccess = { isOn: true, repos: [APP], commits: {}, tools: [] };

describe("runRefReader", () => {
  it("is the cache's shared reader without the grant", () => {
    const { context, hooks } = contextWith(false, []);

    assert.equal(runRefReader(context, ACCESS, "D:/Projects/app"), SHARED);
    assert.equal(hooks.length, 0);
  });

  it("is the cache's shared reader when the task names no checkout", () => {
    const { context, hooks } = contextWith(true, []);

    assert.equal(runRefReader(context, ACCESS, null), SHARED);
    assert.equal(hooks.length, 0);
  });

  it("adds a branch hook that answers null while the checkout can't be located", async () => {
    const fetched: string[] = [];
    const { context, hooks } = contextWith(true, fetched);

    runRefReader(context, ACCESS, "D:/Projects/app");

    assert.equal(hooks.length, 1);
    assert.equal(await hooks[0].pcBranch?.("app", "feature/pc"), null);
    assert.deepEqual(fetched, []);
  });
});
