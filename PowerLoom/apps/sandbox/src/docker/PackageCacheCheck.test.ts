import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PACKAGES } from "@powerloom/sandbox";
import type { SandboxConfig } from "../models/SandboxConfig";
import { PackageCacheCheck, probeOf, type PackageCacheUse } from "./PackageCacheCheck";
import { PACKAGE_CACHE_LABEL } from "./packagesVolume";
import { FakeExecDocker } from "./testing/FakeExecDocker";

const GB_IN_KB = 1024 * 1024;
const config = { cpus: 1, memoryMb: 512, pidsLimit: 64, tmpMb: 64, runtime: null, egressNetwork: "egress", ownerPrefix: "", composeProject: null, packageCacheMaxGb: 20, packageCacheIdleDays: 60 } as SandboxConfig;

function cache(name: string): { Name: string; Labels: Record<string, string> } {
  return { Name: name, Labels: { [PACKAGE_CACHE_LABEL]: name } };
}

function checkWith(fake: FakeExecDocker, open: string[] = []): PackageCacheCheck {
  const use: PackageCacheUse = { isPackagesVolumeOpen: (name) => open.includes(name), generalImage: "powerloom-sandbox:dev" };

  return new PackageCacheCheck(fake.docker, config, use);
}

describe("the package cache check", () => {
  it("removes a cache nothing was used in for the idle days", async () => {
    const fake = new FakeExecDocker();

    fake.volumes = [cache("powerloom-packages-vault-1")];
    fake.answer = () => ({ stdout: "idle\n2048\n", exitCode: 0 });

    await checkWith(fake).run();

    assert.deepEqual(fake.removedVolumes, ["powerloom-packages-vault-1"]);
  });

  it("keeps a cache that is used and within its size", async () => {
    const fake = new FakeExecDocker();

    fake.volumes = [cache("powerloom-packages-vault-1")];
    fake.answer = () => ({ stdout: `used\n${20 * GB_IN_KB}\n`, exitCode: 0 });

    await checkWith(fake).run();

    assert.deepEqual(fake.removedVolumes, []);
  });

  it("resets a used cache over the size cap", async () => {
    const fake = new FakeExecDocker();

    fake.volumes = [cache("powerloom-packages-vault-1")];
    fake.answer = () => ({ stdout: `used\n${20 * GB_IN_KB + 1}\n`, exitCode: 0 });

    await checkWith(fake).run();

    assert.deepEqual(fake.removedVolumes, ["powerloom-packages-vault-1"]);
  });

  it("leaves a cache alone while a sandbox of its vault is open, without even measuring it", async () => {
    const fake = new FakeExecDocker();

    fake.volumes = [cache("powerloom-packages-vault-1")];
    fake.answer = () => ({ stdout: "idle\n999999999\n", exitCode: 0 });

    await checkWith(fake, ["powerloom-packages-vault-1"]).run();

    assert.deepEqual(fake.removedVolumes, []);
    assert.equal(fake.created.length, 0);
  });

  it("leaves a cache alone when a sandbox of its vault opened while it was measured", async () => {
    const fake = new FakeExecDocker();
    const open: string[] = [];

    fake.volumes = [cache("powerloom-packages-vault-1")];
    fake.answer = () => {
      open.push("powerloom-packages-vault-1");

      return { stdout: "idle\n1\n", exitCode: 0 };
    };

    await checkWith(fake, open).run();

    assert.deepEqual(fake.removedVolumes, []);
  });

  it("decides nothing about a cache whose measure was cut off or unreadable", async () => {
    const fake = new FakeExecDocker();

    fake.volumes = [cache("powerloom-packages-vault-1"), cache("powerloom-packages-vault-2")];
    fake.answer = (argv) => (argv.includes("sh") && fake.argvs.length === 1 ? { stdout: "", exitCode: 124 } : { stdout: "garbled", exitCode: 0 });

    await checkWith(fake).run();

    assert.deepEqual(fake.removedVolumes, []);
  });

  it("looks only into this stack's caches, in a container with no network and the cache read-only, removed afterwards", async () => {
    const fake = new FakeExecDocker();

    fake.volumes = [cache("powerloom-packages-vault-1"), cache("flowdev-powerloom-packages-vault-1")];
    fake.answer = () => ({ stdout: "used\n1\n", exitCode: 0 });

    await checkWith(fake).run();

    const options = fake.created[0];

    assert.equal(fake.created.length, 1);
    assert.equal(options.Image, "powerloom-sandbox:dev");
    assert.equal(options.HostConfig?.NetworkMode, "none");
    assert.deepEqual(options.HostConfig?.Mounts, [{ Type: "volume", Source: "powerloom-packages-vault-1", Target: PACKAGES, ReadOnly: true }]);
    assert.deepEqual(fake.started, ["container-1"]);
    assert.deepEqual(fake.removedContainers, ["container-1"]);
    assert.equal(fake.argvs[0][0], "timeout");
  });

  it("goes on with the next cache when one check fails", async () => {
    const fake = new FakeExecDocker();

    fake.volumes = [cache("powerloom-packages-vault-1"), cache("powerloom-packages-vault-2")];
    fake.answer = () => ({ stdout: "idle\n1\n", exitCode: 0 });
    fake.onContainerRemoved = () => undefined;

    const failing = new PackageCacheCheck(
      { ...fake.docker, createContainer: async () => { throw new Error("no such image"); } } as never,
      config,
      { isPackagesVolumeOpen: () => false, generalImage: "missing" },
    );

    await failing.run();

    assert.deepEqual(fake.removedVolumes, []);
  });

  it("runs one check at a time", async () => {
    const fake = new FakeExecDocker();

    fake.volumes = [cache("powerloom-packages-vault-1")];
    fake.answer = () => ({ stdout: "used\n1\n", exitCode: 0 });

    const check = checkWith(fake);

    await Promise.all([check.run(), check.run()]);

    assert.equal(fake.created.length, 1);
  });
});

describe("probeOf", () => {
  it("reads the state and the size the script prints", () => {
    assert.deepEqual(probeOf("idle\n512\n"), { idle: true, sizeKb: 512 });
    assert.deepEqual(probeOf("used\n7\n"), { idle: false, sizeKb: 7 });
  });

  it("reads nothing from anything else", () => {
    assert.equal(probeOf(""), null);
    assert.equal(probeOf("used\n"), null);
    assert.equal(probeOf("maybe\n3\n"), null);
    assert.equal(probeOf("idle\nabc\n"), null);
  });
});
