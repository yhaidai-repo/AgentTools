import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type Docker from "dockerode";
import type { SandboxConfig } from "../models/SandboxConfig";
import { RestoreQueue } from "./RestoreQueue";
import { Sandbox } from "./Sandbox";
import { SandboxRegistry } from "./SandboxRegistry";

const info = { id: "box1", owner: "powerloom-run-6541", expiresAt: "2099-01-01T00:00:00.000Z", workspace: "/workspace", image: "powerloom-sandbox", toolchains: "" };
const config = { cpus: 1, memoryMb: 512, pidsLimit: 64, diskMb: 512, tmpMb: 64, maxCommandMs: 1000, maxSessions: 2, runtime: null, egressNetwork: null, ownerPrefix: "", composeProject: null, imageCatalogPath: null } as SandboxConfig;

// A Docker whose container removal answers `answer`; records what it was asked to remove.
function registryWith(answer: () => Promise<void>, kill: () => Promise<void> = async () => undefined): { registry: SandboxRegistry; removed: string[]; killed: string[]; sandbox: Sandbox } {
  const removed: string[] = [];
  const killed: string[] = [];
  const docker = {
    getContainer: (id: string) => ({ remove: async () => { removed.push(id); await answer(); }, kill: async () => { killed.push(id); await kill(); } }),
    getVolume: () => ({ remove: async () => undefined }),
  } as unknown as Docker;
  const sandbox = new Sandbox(info, "container-1", { name: "packages", shared: true }, docker, config, {} as RestoreQueue);
  const registry = new SandboxRegistry(docker, config);

  (registry as unknown as { sandboxes: Map<string, Sandbox> }).sandboxes.set(info.id, sandbox);

  return { registry, removed, killed, sandbox };
}

describe("removing a sandbox", () => {
  it("forgets it once Docker has removed its container", async () => {
    const { registry, removed, sandbox } = registryWith(async () => undefined);
    const result = await registry.removeSandbox(sandbox);

    assert.deepEqual(result, { ok: true, value: info.owner });
    assert.deepEqual(removed, ["container-1"]);
    assert.equal(registry.find(info.id).ok, false);
  });

  it("counts a container that is already gone as removed", async () => {
    const { registry, sandbox } = registryWith(async () => { throw Object.assign(new Error("no such container"), { statusCode: 404 }); });

    assert.equal((await registry.removeSandbox(sandbox)).ok, true);
    assert.equal(registry.find(info.id).ok, false);
  });

  it("fails, and keeps the sandbox registered for the reaper and the next try, when Docker could not remove the container", async () => {
    const { registry, sandbox } = registryWith(async () => { throw Object.assign(new Error("device busy"), { statusCode: 500 }); });
    const result = await registry.removeSandbox(sandbox);

    assert.equal(result.ok, false);
    assert.match(result.ok ? "" : result.reason, /could not be removed.*device busy.*may still be running/);
    assert.equal(registry.find(info.id).ok, true);
  });

  it("leaves a sandbox it could not remove out of the owners removeWhere answers with", async () => {
    const { registry } = registryWith(async () => { throw Object.assign(new Error("device busy"), { statusCode: 500 }); });

    assert.deepEqual(await registry.removeWhere(() => true), []);
    assert.equal(registry.find(info.id).ok, true);
  });
});

describe("stopping a sandbox for its disk", () => {
  it("kills the container through Docker, removes the sandbox as any other, and tells the next call why", async () => {
    const { registry, removed, killed, sandbox } = registryWith(async () => undefined);

    await registry.stopForDisk(sandbox, "the workspace uses 900 MB, over its 400 MB cap");

    const found = registry.find(info.id);

    assert.deepEqual(killed, ["container-1"]);
    assert.deepEqual(removed, ["container-1"]);
    assert.equal(found.ok, false);
    assert.match(found.ok ? "" : found.reason, /^The sandbox box1 was stopped and removed because the workspace uses 900 MB, over its 400 MB cap; everything in it is gone. Open a new one with sandbox_open/);
    assert.doesNotMatch(found.ok ? "" : found.reason, /^No sandbox /);
  });

  it("tells a call that arrives while the container is still being removed why", async () => {
    let finishRemoval = () => undefined as void;
    const { registry, sandbox } = registryWith(() => new Promise<void>((resolve) => { finishRemoval = resolve; }));
    const stopping = registry.stopForDisk(sandbox, "the workspace uses 900 MB, over its 400 MB cap");

    await new Promise((resolve) => setImmediate(resolve));

    const found = registry.find(info.id);
    const listed = registry.list(info.owner);

    finishRemoval();
    await stopping;

    assert.deepEqual(listed, []);
    assert.match(found.ok ? "" : found.reason, /was stopped and removed because the workspace uses 900 MB/);
  });

  it("removes the sandbox although killing the container failed", async () => {
    const { registry, removed, sandbox } = registryWith(async () => undefined, async () => { throw Object.assign(new Error("is not running"), { statusCode: 409 }); });

    await registry.stopForDisk(sandbox, "the workspace could not be measured");

    assert.deepEqual(removed, ["container-1"]);
    assert.equal(registry.find(info.id).ok, false);
  });

  it("keeps the stop reason, and the sandbox for the next try, when the container could not be removed", async () => {
    const { registry, removed, sandbox } = registryWith(async () => { throw Object.assign(new Error("device busy"), { statusCode: 500 }); });

    await registry.stopForDisk(sandbox, "the workspace uses 900 MB, over its 400 MB cap");

    const found = registry.find(info.id);

    await registry.removeWhere(() => true);

    assert.match(found.ok ? "" : found.reason, /was stopped and removed because the workspace uses 900 MB/);
    assert.deepEqual(removed, ["container-1", "container-1"]);
  });

  it("answers a sandbox that was never there as before", () => {
    const { registry } = registryWith(async () => undefined);
    const found = registry.find("other");

    assert.match(found.ok ? "" : found.reason, /^No sandbox other: it was closed, it expired/);
  });
});
