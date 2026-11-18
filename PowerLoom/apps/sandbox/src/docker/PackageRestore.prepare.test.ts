import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type Docker from "dockerode";
import type { Outcome } from "../models/Outcome";
import type { PreparedRestore } from "../models/PreparedRestore";
import type { RestoreRequest } from "../models/RestoreRequest";
import type { SandboxConfig } from "../models/SandboxConfig";
import { PackageRestore } from "./PackageRestore";
import { RestoreQueue } from "./RestoreQueue";

const config = { egressNetwork: "egress" } as unknown as SandboxConfig;
const options = { credentials: [], hosts: [], additions: [] };

function prepared(what: RestoreRequest): Outcome<PreparedRestore> {
  const restore = new PackageRestore({} as Docker, config, new RestoreQueue(), "packages") as unknown as { prepare(what: RestoreRequest, options: unknown): Outcome<PreparedRestore> };

  return restore.prepare(what, options);
}

describe("PackageRestore's preparation (KI-020)", () => {
  it("extracts the repo's tar into its own folder, and into the restore workspace when sibling repos come beside it", () => {
    const alone = prepared({ repo: "app", target: "App.sln" });
    const beside = prepared({ repo: "app", target: "Signals/PVS.Signals.sln", siblings: ["shared"] });

    assert.ok(alone.ok && beside.ok);
    assert.equal(alone.value.extractTo, "/work/app");
    assert.equal(beside.value.extractTo, "/work");
    assert.equal(beside.value.repoRoot, "/work/app");
    assert.equal(beside.value.where.folder, "/work/app/Signals");
  });

  it("refuses a sibling that is no repo folder name", () => {
    const refused = prepared({ repo: "app", target: "", siblings: ["../etc"] });

    assert.equal(refused.ok, false);
    assert.match(refused.ok ? "" : refused.reason, /"\.\.\/etc" is not a repo folder name/);
  });
});
