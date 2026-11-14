import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SandboxConfig } from "../models/SandboxConfig";
import { COPIED_FILES_MB, FILE_LIMIT_MB, OUTPUT_MB, SCRATCH_MB, sandboxContainerOptions } from "./sandboxContainerOptions";

const config = { cpus: 2, memoryMb: 1024, pidsLimit: 100, tmpMb: 64, runtime: null, ownerPrefix: "", composeProject: null } as SandboxConfig;
const expiresAt = new Date("2026-11-15T12:00:00Z");

function optionsOf(scratch: boolean) {
  return sandboxContainerOptions(config, "powerloom-sandbox", "pkg-volume", "abc", "powerloom-run-1", expiresAt, [], scratch).HostConfig!;
}

describe("the sandbox's size-bounded data folders", () => {
  it("puts the copied files and the extracted files on memory filesystems of a fixed size, owner-only and noexec, in every sandbox", () => {
    for (const scratch of [false, true]) {
      const tmpfs = optionsOf(scratch).Tmpfs!;

      assert.match(tmpfs["/workspace/files"], new RegExp(`noexec.*size=${COPIED_FILES_MB}m.*uid=1000.*mode=700`));
      assert.match(tmpfs["/workspace/extracted"], new RegExp(`noexec.*size=${SCRATCH_MB}m.*uid=1000.*mode=700`));
      assert.match(tmpfs["/workspace/files"], /nosuid,nodev/);
    }
  });

  it("keeps the workspace volume for a sandbox with a repo, and makes all of /workspace a bounded memory filesystem for one with none", () => {
    const withRepo = optionsOf(false);
    const withNone = optionsOf(true);

    assert.equal(withRepo.Tmpfs!["/workspace"], undefined);
    assert.ok(withRepo.Mounts!.some((mount) => mount.Target === "/workspace" && mount.Type === "volume"));
    assert.match(withNone.Tmpfs!["/workspace"], new RegExp(`size=${SCRATCH_MB}m.*uid=1000`));
    assert.match(withNone.Tmpfs!["/workspace"], /rw,exec,/);
    assert.match(withNone.Tmpfs!["/workspace/.out"], new RegExp(`noexec.*size=${OUTPUT_MB}m`));
    assert.equal(withRepo.Tmpfs!["/workspace/.out"], undefined);
    assert.equal(withNone.Mounts!.some((mount) => mount.Target === "/workspace"), false);
    assert.ok(withNone.Mounts!.some((mount) => mount.Target === "/packages" || mount.Source === "pkg-volume"));
  });

  it("keeps the other memory filesystems, and limits the size of one file a command writes", () => {
    const host = optionsOf(false);
    const fsize = host.Ulimits!.find((limit) => limit.Name === "fsize");

    assert.ok(host.Tmpfs!["/tmp"]);
    assert.ok(host.Tmpfs!["/home/sandbox"]);
    assert.deepEqual(fsize, { Name: "fsize", Soft: FILE_LIMIT_MB * 1024 * 1024, Hard: FILE_LIMIT_MB * 1024 * 1024 });
    assert.ok(host.Ulimits!.some((limit) => limit.Name === "nofile"));
  });
});
