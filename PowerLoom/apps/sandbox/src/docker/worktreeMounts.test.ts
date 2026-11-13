import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SandboxWorktree } from "@powerloom/sandbox";
import type { SandboxConfig } from "../models/SandboxConfig";
import { sandboxContainerOptions } from "./sandboxContainerOptions";
import { worktreeMounts } from "./worktreeMounts";

const config = { cpus: 2, memoryMb: 1024, pidsLimit: 100, tmpMb: 64, runtime: null, ownerPrefix: "", composeProject: null, worktreeVolume: "cache-volume", worktreeRoot: "/repo-cache" } as SandboxConfig;
const worktree: SandboxWorktree = {
  path: "/repo-cache/.worktrees/team/app/feature-1",
  runRepo: "/repo-cache/.runs/team/app/run-7",
  objectsDir: "/repo-cache/team/app/.git/objects",
};

function mountsOf(request: SandboxWorktree, settings: SandboxConfig = config) {
  const mounts = worktreeMounts(settings, request);

  assert.ok(mounts.ok, mounts.ok ? "" : mounts.reason);

  return mounts.value.map((mount) => ({ type: mount.Type, target: mount.Target, readOnly: mount.ReadOnly ?? false, subpath: (mount.VolumeOptions as { Subpath?: string } | undefined)?.Subpath }));
}

function refusal(request: SandboxWorktree, settings: SandboxConfig = config): string {
  const mounts = worktreeMounts(settings, request);

  assert.equal(mounts.ok, false);

  return mounts.ok ? "" : mounts.reason;
}

describe("worktreeMounts", () => {
  it("mounts the worktree, the run's own git dir and the shared object store at the runner's own paths, with the control paths and the object store read-only", () => {
    assert.deepEqual(mountsOf(worktree), [
      { type: "volume", target: worktree.path, readOnly: false, subpath: ".worktrees/team/app/feature-1" },
      { type: "volume", target: `${worktree.path}/.claude`, readOnly: true, subpath: ".worktrees/team/app/feature-1/.claude" },
      { type: "volume", target: `${worktree.path}/.codex`, readOnly: true, subpath: ".worktrees/team/app/feature-1/.codex" },
      { type: "volume", target: `${worktree.path}/.agents`, readOnly: true, subpath: ".worktrees/team/app/feature-1/.agents" },
      { type: "volume", target: `${worktree.path}/.git`, readOnly: true, subpath: ".worktrees/team/app/feature-1/.git" },
      { type: "volume", target: worktree.runRepo, readOnly: false, subpath: ".runs/team/app/run-7" },
      { type: "volume", target: `${worktree.runRepo}/config`, readOnly: true, subpath: ".runs/team/app/run-7/config" },
      { type: "volume", target: `${worktree.runRepo}/hooks`, readOnly: true, subpath: ".runs/team/app/run-7/hooks" },
      { type: "volume", target: worktree.objectsDir, readOnly: true, subpath: "team/app/.git/objects" },
    ]);
  });

  it("mounts nothing else of the shared clone: not its config, refs, logs, packed-refs or worktree admin dirs", () => {
    const targets = mountsOf(worktree).map((mount) => mount.target);

    assert.equal(targets.some((target) => target.startsWith("/repo-cache/team/") && target !== worktree.objectsDir), false);
    assert.equal(targets.some((target) => target.includes("/worktrees/")), false);
  });

  it("mounts all of it read-only for a throwaway sandbox that only reads the run's git dir", () => {
    assert.ok(mountsOf({ ...worktree, readOnly: true }).every((mount) => mount.readOnly));
  });

  it("reads the volume without copying image content into it", () => {
    const first = worktreeMounts(config, worktree);

    assert.ok(first.ok);
    assert.equal((first.value[0].VolumeOptions as { NoCopy?: boolean }).NoCopy, true);
    assert.equal(first.value[0].Source, "cache-volume");
  });

  it("refuses every path that is not a normalized absolute path below the cache root", () => {
    assert.match(refusal({ ...worktree, path: "/repo-cache/../etc" }), /not a normalized absolute path below \/repo-cache/);
    assert.match(refusal({ ...worktree, path: "/etc/passwd" }), /below \/repo-cache/);
    assert.match(refusal({ ...worktree, path: "relative/path" }), /below \/repo-cache/);
    assert.match(refusal({ ...worktree, path: "/repo-cache" }), /below \/repo-cache/);
    assert.match(refusal({ ...worktree, path: "/repo-cache-other/x" }), /below \/repo-cache/);
    assert.match(refusal({ ...worktree, path: `${worktree.path}/` }), /below \/repo-cache/);
    assert.match(refusal({ ...worktree, runRepo: "/repo-cache/.runs/../../.." }), /below \/repo-cache/);
    assert.match(refusal({ ...worktree, objectsDir: "/repo-cache/x\0y" }), /below \/repo-cache/);
  });

  it("refuses a run git dir outside the runs folder and an object store that is not a clone's .git/objects", () => {
    assert.match(refusal({ ...worktree, runRepo: "/repo-cache/team/app/.git" }), /below <root>\/\.runs\//);
    assert.match(refusal({ ...worktree, runRepo: "/repo-cache/.worktrees/team/app/other" }), /below <root>\/\.runs\//);
    assert.match(refusal({ ...worktree, objectsDir: "/repo-cache/team/app/.git/refs" }), /\.git\/objects of the shared clone/);
    assert.match(refusal({ ...worktree, objectsDir: "/repo-cache/.runs/team/app/run-7/objects" }), /\.git\/objects of the shared clone/);
  });

  it("refuses paths that overlap", () => {
    assert.match(refusal({ ...worktree, path: "/repo-cache/.runs/team/app/run-7/inside" }), /overlap/);
    assert.match(refusal({ ...worktree, path: "/repo-cache/team/app/.git/objects/x" }), /overlap/);
  });

  it("refuses a service with no worktree volume", () => {
    assert.match(refusal(worktree, { ...config, worktreeVolume: null }), /SANDBOX_WORKTREE_VOLUME/);
  });
});

describe("a sandbox container with a worktree", () => {
  const expiresAt = new Date("2026-11-12T12:00:00Z");

  it("adds the mounts after its own, and lets git trust the volume's folders by environment", () => {
    const mounts = worktreeMounts(config, worktree);

    assert.ok(mounts.ok);

    const options = sandboxContainerOptions(config, "powerloom-sandbox", "packages", "aaa111", "powerloom-run-1", expiresAt, mounts.value);

    assert.equal(options.HostConfig?.Mounts?.length, 2 + mounts.value.length);
    assert.equal(options.HostConfig?.Mounts?.[2].Target, worktree.path);
    assert.equal(options.HostConfig?.NetworkMode, "none");
    assert.ok(options.Env?.includes("GIT_CONFIG_KEY_0=safe.directory"));
    assert.ok(options.Env?.includes("GIT_CONFIG_VALUE_0=*"));
  });

  it("is the same without a worktree: two mounts and no git trust setting", () => {
    const options = sandboxContainerOptions(config, "powerloom-sandbox", "packages", "aaa111", "powerloom-run-1", expiresAt);

    assert.equal(options.HostConfig?.Mounts?.length, 2);
    assert.equal(options.Env?.some((entry) => entry.startsWith("GIT_CONFIG_")), false);
  });
});
