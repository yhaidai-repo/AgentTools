import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { after, before, describe, it } from "node:test";
import Docker from "dockerode";
import type { SandboxInfo } from "@powerloom/sandbox";
import { PackageRestore } from "./docker/PackageRestore";
import { RestoreQueue } from "./docker/RestoreQueue";
import type { SandboxConfig } from "./models/SandboxConfig";

// FR-147 against real Docker (opt-in: SANDBOX_DOCKER_IT=1, the powerloom-sandbox:dev image built, or SANDBOX_IMAGE): one Windows-only project stops a solution's whole restore on
// Linux with NETSDK1100; the restore runs once more with Windows targeting. The egress network is Docker's "none" and the repo's only package source is an empty folder, so the
// Windows packs are missing, which must not fail the restore. A throwaway packages volume, removed afterwards.
const enabled = process.env.SANDBOX_DOCKER_IT === "1";
const docker = new Docker();
const OWNER_PREFIX = "wtit-";
const VOLUME = `wtit-fr147-packages-${process.pid}`;
const PLAIN_PROJECTS = Array.from({ length: 80 }, (_, index) => `Lib${index}`);
const config = { egressNetwork: "none", proxyUrl: "http://none.invalid:3128", proxySecret: null, restoreTimeoutMs: 240_000, cpus: 1, memoryMb: 1536, pidsLimit: 512, diskMb: 512, tmpMb: 128, runtime: null, ownerPrefix: OWNER_PREFIX, composeProject: null } as unknown as SandboxConfig;
const sandbox: SandboxInfo = { id: `fr147${process.pid}`, owner: `${OWNER_PREFIX}fr147`, expiresAt: new Date(Date.now() + 600_000).toISOString(), workspace: "/workspace", image: process.env.SANDBOX_IMAGE ?? "powerloom-sandbox:dev", toolchains: "" };

describe("restoring a solution with a Windows-only project (real Docker)", { skip: !enabled }, () => {
  const folder = mkdtempSync(join(tmpdir(), "fr147-"));

  before(() => {
    mkdirSync(join(folder, "feed"));
    writeFileSync(join(folder, "feed", ".keep"), "");
    writeFileSync(join(folder, "nuget.config"), '<configuration><packageSources><clear /><add key="local" value="feed" /></packageSources></configuration>');
    PLAIN_PROJECTS.forEach((name) => writeProject(folder, name, "<TargetFramework>net10.0</TargetFramework>"));
    writeProject(folder, "Win", "<TargetFramework>net10.0-windows</TargetFramework><UseWPF>true</UseWPF>");
    writeFileSync(join(folder, "App.slnx"), `<Solution>${[...PLAIN_PROJECTS, "Win"].map((name) => `<Project Path="${name}/${name}.csproj" />`).join("")}</Solution>`);
  });

  after(async () => {
    rmSync(folder, { recursive: true, force: true });
    await docker.getVolume(VOLUME).remove().catch(() => undefined);
  });

  const restoring = (target: string) => new PackageRestore(docker, config, new RestoreQueue(), VOLUME).restore(sandbox, { repo: "app", target }, tarOf(folder), { credentials: [], hosts: [], additions: [] }, new AbortController().signal);

  it("restores a solution of many projects in two runs of one step and names the Windows one", async () => {
    const answer = await restoring("App.slnx");

    assert.ok(answer.ok, answer.ok ? "" : answer.reason);
    assert.deepEqual(answer.value.steps.map((step) => step.label), ["dotnet restore App.slnx (with Windows targeting)"]);
    assert.match(answer.value.skipped.join("\n"), /needs Windows \(NETSDK1100\): Win\/Win\.csproj\./);
  });

  it("does not fail when the sources lack the Windows packs", async () => {
    const answer = await restoring("Win/Win.csproj");

    assert.ok(answer.ok, answer.ok ? "" : answer.reason);
    assert.equal(answer.value.ok, true, JSON.stringify(answer.value));
    assert.match(answer.value.skipped.join("\n"), /Win\.csproj.*lack the Windows packs/);
  });
});

function writeProject(root: string, name: string, properties: string): void {
  mkdirSync(join(root, name));
  writeFileSync(join(root, name, `${name}.csproj`), `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup>${properties}</PropertyGroup></Project>`);
}

function tarOf(root: string): Readable {
  return Readable.from([spawnSync("tar", ["-c", "-C", root, "--", "."], { maxBuffer: 64 * 1024 * 1024 }).stdout]);
}
