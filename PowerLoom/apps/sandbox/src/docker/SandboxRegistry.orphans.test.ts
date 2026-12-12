import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SANDBOX_EXPIRES_LABEL, SANDBOX_LABEL, SANDBOX_STACK_LABEL } from "@powerloom/sandbox";
import type Docker from "dockerode";
import type { SandboxConfig } from "../models/SandboxConfig";
import { PROBE_ID } from "./PackageCacheCheck";
import type { RestoreQueue } from "./RestoreQueue";
import { Sandbox } from "./Sandbox";
import { SandboxRegistry } from "./SandboxRegistry";

const MINUTE = 60_000;
const config = { cpus: 1, memoryMb: 512, pidsLimit: 64, diskMb: 512, tmpMb: 64, maxCommandMs: 1000, maxSessions: 2, runtime: null, egressNetwork: null, ownerPrefix: "", composeProject: null, imageCatalogPath: null } as SandboxConfig;
const info = { id: "live1", owner: "powerloom-run-1", expiresAt: "2099-01-01T00:00:00.000Z", workspace: "/workspace", image: "powerloom-sandbox", toolchains: "" };

interface FakeContainer {
  id: string;
  sandbox: string;
  ageMinutes: number;
  expiresInMinutes?: number;
  stack?: string;
}

interface FakeVolume {
  name: string;
  sandbox: string;
  ageMinutes: number;
  stack?: string;
}

function dockerWith(containers: FakeContainer[], volumes: FakeVolume[], failRemoving: string[] = []) {
  const removedContainers: string[] = [];
  const removedVolumes: string[] = [];
  const stackLabel = (stack?: string) => (stack === undefined ? {} : { [SANDBOX_STACK_LABEL]: stack });
  const docker = {
    listContainers: async () => containers.map((entry) => ({
      Id: entry.id,
      Created: Math.floor((Date.now() - entry.ageMinutes * MINUTE) / 1000),
      Labels: { [SANDBOX_LABEL]: entry.sandbox, ...stackLabel(entry.stack), ...(entry.expiresInMinutes === undefined ? {} : { [SANDBOX_EXPIRES_LABEL]: new Date(Date.now() + entry.expiresInMinutes * MINUTE).toISOString() }) },
    })),
    getContainer: (id: string) => ({ remove: async () => { if (failRemoving.includes(id)) { throw new Error("device busy"); } removedContainers.push(id); } }),
    listVolumes: async () => ({ Volumes: volumes.map((entry) => ({ Name: entry.name, CreatedAt: new Date(Date.now() - entry.ageMinutes * MINUTE).toISOString(), Labels: { [SANDBOX_LABEL]: entry.sandbox, ...stackLabel(entry.stack) } })) }),
    getVolume: (name: string) => ({ remove: async () => { removedVolumes.push(name); } }),
  } as unknown as Docker;

  return { docker, removedContainers, removedVolumes };
}

function registryWithLiveSandbox(docker: Docker): { registry: SandboxRegistry; sandbox: Sandbox } {
  const sandbox = new Sandbox(info, "container-live", { name: "powerloom-sandbox-live1-packages", shared: false }, docker, config, {} as RestoreQueue);
  const registry = new SandboxRegistry(docker, config);

  (registry as unknown as { sandboxes: Map<string, Sandbox> }).sandboxes.set(info.id, sandbox);

  return { registry, sandbox };
}

describe("reaping what no sandbox owns", () => {
  it("removes an old container whose sandbox is not in the registry, and keeps a live sandbox's, a young one's and another stack's", async () => {
    const host = dockerWith(
      [
        { id: "live", sandbox: "live1", ageMinutes: 30 },
        { id: "gone-old", sandbox: "gone1", ageMinutes: 5 },
        { id: "gone-young", sandbox: "gone2", ageMinutes: 1 },
        { id: "other-stack", sandbox: "gone3", ageMinutes: 60, stack: "flowdev-" },
      ],
      [],
    );
    const { registry } = registryWithLiveSandbox(host.docker);

    await registry.reap();

    assert.deepEqual(host.removedContainers, ["gone-old"]);
  });

  it("removes a young container whose expiry has passed, and keeps one that is young and still valid", async () => {
    const host = dockerWith(
      [
        { id: "expired", sandbox: "gone1", ageMinutes: 1, expiresInMinutes: -1 },
        { id: "valid", sandbox: "gone2", ageMinutes: 1, expiresInMinutes: 30 },
        { id: "old-valid", sandbox: "gone3", ageMinutes: 10, expiresInMinutes: 30 },
      ],
      [],
    );

    await registryWithLiveSandbox(host.docker).registry.reap();

    assert.deepEqual(host.removedContainers, ["expired", "old-valid"]);
  });

  it("keeps a container of a sandbox that is being opened, whatever its age", async () => {
    const host = dockerWith([{ id: "opening", sandbox: "new1", ageMinutes: 10, expiresInMinutes: -5 }], [{ name: "new1-packages", sandbox: "new1", ageMinutes: 10 }]);
    const { registry } = registryWithLiveSandbox(host.docker);

    (registry as unknown as { opening: Map<string, string> }).opening.set("new1", "new1-packages");
    await registry.reap();

    assert.deepEqual(host.removedContainers, []);
    assert.deepEqual(host.removedVolumes, []);
  });

  it("keeps a package cache check's container while it runs, and removes it once it has expired", async () => {
    const running = dockerWith([{ id: "probe", sandbox: PROBE_ID, ageMinutes: 4, expiresInMinutes: 10 }], []);
    const expired = dockerWith([{ id: "probe", sandbox: PROBE_ID, ageMinutes: 20, expiresInMinutes: -1 }], []);

    await registryWithLiveSandbox(running.docker).registry.reap();
    await registryWithLiveSandbox(expired.docker).registry.reap();

    assert.deepEqual(running.removedContainers, []);
    assert.deepEqual(expired.removedContainers, ["probe"]);
  });

  it("removes an old volume whose sandbox is not in the registry, and keeps a live sandbox's, a young one's and another stack's", async () => {
    const host = dockerWith([], [
      { name: "live1-packages", sandbox: "live1", ageMinutes: 30 },
      { name: "gone-old-packages", sandbox: "gone1", ageMinutes: 5 },
      { name: "gone-young-packages", sandbox: "gone2", ageMinutes: 1 },
      { name: "other-packages", sandbox: "gone3", ageMinutes: 60, stack: "flowdev-" },
    ]);

    await registryWithLiveSandbox(host.docker).registry.reap();

    assert.deepEqual(host.removedVolumes, ["gone-old-packages"]);
  });

  it("goes on with the others when one removal fails, and still answers the owners of the expired sandboxes", async () => {
    const host = dockerWith([{ id: "stuck", sandbox: "gone1", ageMinutes: 9 }, { id: "fine", sandbox: "gone2", ageMinutes: 9 }], [{ name: "gone2-packages", sandbox: "gone2", ageMinutes: 9 }], ["stuck"]);
    const { registry, sandbox } = registryWithLiveSandbox(host.docker);

    (sandbox as unknown as { info: { expiresAt: string } }).info = { ...info, expiresAt: "2000-01-01T00:00:00.000Z" };

    assert.deepEqual(await registry.reap(), [info.owner]);
    assert.deepEqual(host.removedContainers, ["container-live", "fine"]);
    assert.deepEqual(host.removedVolumes, ["powerloom-sandbox-live1-packages", "gone2-packages"]);
  });

  it("does not fail the reap when the listing fails", async () => {
    const docker = { listContainers: async () => { throw new Error("socket closed"); } } as unknown as Docker;
    const { registry } = registryWithLiveSandbox(docker);

    assert.deepEqual(await registry.reap(), []);
  });

  it("runs one sweep at a time", async () => {
    let listings = 0;
    let release = () => {};
    const docker = {
      listContainers: async () => { listings++; await new Promise<void>((resolve) => { release = resolve; }); return []; },
      listVolumes: async () => ({ Volumes: [] }),
    } as unknown as Docker;
    const { registry } = registryWithLiveSandbox(docker);
    const first = registry.reap();
    const second = registry.reap();

    await new Promise((resolve) => setImmediate(resolve));
    release();
    await Promise.all([first, second]);

    assert.equal(listings, 1);
  });
});

describe("a sandbox's work", () => {
  it("is aborted when the sandbox is removed, also when its container could not be removed", async () => {
    const failing = { getContainer: () => ({ remove: async () => { throw Object.assign(new Error("device busy"), { statusCode: 500 }); } }), getVolume: () => ({ remove: async () => undefined }) } as unknown as Docker;
    const { registry, sandbox } = registryWithLiveSandbox(failing);

    assert.equal(sandbox.signal.aborted, false);

    await registry.removeSandbox(sandbox);

    assert.equal(sandbox.signal.aborted, true);
  });

  it("knows which packages volumes sandboxes use", () => {
    const { registry } = registryWithLiveSandbox(dockerWith([], []).docker);

    (registry as unknown as { opening: Map<string, string> }).opening.set("new1", "powerloom-packages-vault-1");

    assert.equal(registry.isPackagesVolumeOpen("powerloom-sandbox-live1-packages"), true);
    assert.equal(registry.isPackagesVolumeOpen("powerloom-packages-vault-1"), true);
    assert.equal(registry.isPackagesVolumeOpen("powerloom-packages-vault-2"), false);
  });
});
