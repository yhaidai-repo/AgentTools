import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type Docker from "dockerode";
import type { SandboxConfig } from "../models/SandboxConfig";
import { SandboxRegistry } from "./SandboxRegistry";

const config = { cpus: 1, memoryMb: 512, pidsLimit: 64, diskMb: 512, tmpMb: 64, maxCommandMs: 1000, maxSessions: 2, tmpfsMb: 64, runtime: null, egressNetwork: null, ownerPrefix: "", composeProject: null, imageCatalogPath: null } as unknown as SandboxConfig;
const request = { owner: "powerloom-run-1", ttlMinutes: 5 };

interface Calls {
  volumesCreated: string[];
  volumesRemoved: string[];
  containersCreated: number;
  containersRemoved: string[];
}

interface Failures {
  inspect?: Error;
  createContainer?: Error;
  startContainer?: Error;
}

function dockerWith(failures: Failures): { docker: Docker; calls: Calls } {
  const calls: Calls = { volumesCreated: [], volumesRemoved: [], containersCreated: 0, containersRemoved: [] };
  const docker = {
    createVolume: async (options: { Name: string }) => { calls.volumesCreated.push(options.Name); },
    getVolume: (name: string) => ({ remove: async () => { calls.volumesRemoved.push(name); } }),
    getImage: () => ({ inspect: async () => { if (failures.inspect) { throw failures.inspect; } return { Config: { Labels: {} } }; } }),
    createContainer: async () => {
      if (failures.createContainer) {
        throw failures.createContainer;
      }

      calls.containersCreated++;

      return { id: "container-1", start: async () => { if (failures.startContainer) { throw failures.startContainer; } } };
    },
    getContainer: (id: string) => ({ remove: async () => { calls.containersRemoved.push(id); } }),
  } as unknown as Docker;

  return { docker, calls };
}

describe("opening a sandbox that fails to start", () => {
  it("creates nothing when the image's toolchains cannot be read", async () => {
    const { docker, calls } = dockerWith({ inspect: new Error("no such image") });

    await assert.rejects(new SandboxRegistry(docker, config).open(request), /no such image/);

    assert.deepEqual(calls.volumesCreated, []);
    assert.equal(calls.containersCreated, 0);
  });

  it("removes the packages volume it created when the container cannot be created", async () => {
    const { docker, calls } = dockerWith({ createContainer: new Error("bad mount") });

    await assert.rejects(new SandboxRegistry(docker, config).open(request), /bad mount/);

    assert.equal(calls.volumesCreated.length, 1);
    assert.deepEqual(calls.volumesRemoved, calls.volumesCreated);
  });

  it("removes the container and its volume when the container cannot start", async () => {
    const { docker, calls } = dockerWith({ startContainer: new Error("cannot start") });

    await assert.rejects(new SandboxRegistry(docker, config).open(request), /cannot start/);

    assert.deepEqual(calls.containersRemoved, ["container-1"]);
    assert.deepEqual(calls.volumesRemoved, calls.volumesCreated);
  });
});

describe("removing the leftovers of an earlier start", () => {
  it("goes on with the other containers and volumes when one removal fails", async () => {
    const removed: string[] = [];
    const labels = { "powerloom.sandbox": "x" };
    const docker = {
      listContainers: async () => [{ Id: "c1", Labels: labels }, { Id: "c2", Labels: labels }],
      getContainer: (id: string) => ({ remove: async () => { if (id === "c1") { throw new Error("device busy"); } removed.push(id); } }),
      listVolumes: async () => ({ Volumes: [{ Name: "v1", Labels: labels }, { Name: "v2", Labels: labels }] }),
      getVolume: (name: string) => ({ remove: async () => { if (name === "v1") { throw new Error("in use"); } removed.push(name); } }),
    } as unknown as Docker;

    const count = await new SandboxRegistry(docker, config).removeLeftovers();

    assert.deepEqual(removed, ["c2", "v2"]);
    assert.equal(count, 1);
  });
});
