import assert from "node:assert/strict";
import { test } from "node:test";
import { SANDBOX_LABEL, SANDBOX_OWNER_LABEL, SANDBOX_STACK_LABEL } from "@powerloom/sandbox";
import type Docker from "dockerode";
import type { SandboxConfig } from "../models/SandboxConfig";
import { packagesVolumeOf } from "./packagesVolume";
import { SandboxRegistry } from "./SandboxRegistry";
import { restoreContainerOptions, sandboxContainerOptions } from "./sandboxContainerOptions";

const expiresAt = new Date("2026-11-07T12:00:00Z");

function configWith(ownerPrefix: string): SandboxConfig {
  return { cpus: 2, memoryMb: 1024, pidsLimit: 100, tmpMb: 64, runtime: null, egressNetwork: null, ownerPrefix, imageCatalogPath: null, composeProject: null } as SandboxConfig;
}

// The Docker host of two stacks: the live one's containers (made before the stack label existed, so unlabelled) and the dev stack's.
function dockerWith(containers: { id: string; stack?: string; owner: string }[], volumes: { name: string; stack?: string }[]) {
  const removedContainers: string[] = [];
  const removedVolumes: string[] = [];

  const docker = {
    listContainers: async () => containers.map((entry) => ({ Id: entry.id, Labels: { [SANDBOX_LABEL]: entry.id, [SANDBOX_OWNER_LABEL]: entry.owner, ...(entry.stack === undefined ? {} : { [SANDBOX_STACK_LABEL]: entry.stack }) } })),
    getContainer: (id: string) => ({ remove: async () => { removedContainers.push(id); } }),
    listVolumes: async () => ({ Volumes: volumes.map((entry) => ({ Name: entry.name, Labels: { [SANDBOX_LABEL]: entry.name, ...(entry.stack === undefined ? {} : { [SANDBOX_STACK_LABEL]: entry.stack }) } })) }),
    getVolume: (name: string) => ({ remove: async () => { removedVolumes.push(name); } }),
  } as unknown as Docker;

  return { docker, removedContainers, removedVolumes };
}

const HOST = {
  containers: [{ id: "live-old", owner: "powerloom-run-1" }, { id: "live-new", stack: "", owner: "powerloom-run-2" }, { id: "dev", stack: "flowdev-", owner: "flowdev-powerloom-run-3" }],
  volumes: [{ name: "live-old-packages" }, { name: "live-new-packages", stack: "" }, { name: "dev-packages", stack: "flowdev-" }],
};

test("the live stack's service start removes its own leftovers, with or without the stack label, and not the dev stack's", async () => {
  const host = dockerWith(HOST.containers, HOST.volumes);

  const count = await new SandboxRegistry(host.docker, configWith("")).removeLeftovers();

  assert.equal(count, 2);
  assert.deepEqual(host.removedContainers, ["live-old", "live-new"]);
  assert.deepEqual(host.removedVolumes, ["live-old-packages", "live-new-packages"]);
});

test("the dev stack's service start removes only its own leftovers, never the live stack's sandboxes", async () => {
  const host = dockerWith(HOST.containers, HOST.volumes);

  const count = await new SandboxRegistry(host.docker, configWith("flowdev-")).removeLeftovers();

  assert.equal(count, 1);
  assert.deepEqual(host.removedContainers, ["dev"]);
  assert.deepEqual(host.removedVolumes, ["dev-packages"]);
});

test("a stack's containers carry its prefix as the stack label, and its shared package caches its prefix in the name", () => {
  const sandbox = sandboxContainerOptions(configWith("flowdev-"), "powerloom-flowdev-sandbox", "cache", "aaa111", "flowdev-powerloom-run-1", expiresAt);
  const restore = restoreContainerOptions(configWith("flowdev-"), "powerloom-flowdev-sandbox", "http://sandbox-egress:3128", "cache", "aaa111", "flowdev-powerloom-run-1", expiresAt);

  assert.equal(sandbox.Labels?.[SANDBOX_STACK_LABEL], "flowdev-");
  assert.equal(restore.Labels?.[SANDBOX_STACK_LABEL], "flowdev-");
  assert.match(packagesVolumeOf("aaa111", "Team Vault", "flowdev-").name, /^flowdev-powerloom-packages-team-vault-[0-9a-f]{10}$/);
  assert.match(packagesVolumeOf("aaa111", "Team Vault").name, /^powerloom-packages-team-vault-[0-9a-f]{10}$/);
});
