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

// KI-020 against real Docker (opt-in: SANDBOX_DOCKER_IT=1, the powerloom-sandbox:dev image built): a solution that references a sibling repo (`../shared/Lib.csproj`, as PVS.Internal's
// references `..\PVS.Shared\...`) fails to restore with MSB3202 when only its own repo is sent, and restores when the sibling comes beside it in the same tar. The restore container
// needs no network here (no package is fetched), so the egress network is Docker's "none". A throwaway packages volume, removed afterwards.
const enabled = process.env.SANDBOX_DOCKER_IT === "1";
const docker = new Docker();
const OWNER_PREFIX = "wtit-";
const VOLUME = `wtit-ki020-packages-${process.pid}`;
const config = { egressNetwork: "none", proxyUrl: "http://none.invalid:3128", proxySecret: null, restoreTimeoutMs: 240_000, cpus: 1, memoryMb: 1536, pidsLimit: 512, diskMb: 512, tmpMb: 128, runtime: null, ownerPrefix: OWNER_PREFIX, composeProject: null } as unknown as SandboxConfig;
const sandbox: SandboxInfo = { id: `ki020${process.pid}`, owner: `${OWNER_PREFIX}ki020`, expiresAt: new Date(Date.now() + 600_000).toISOString(), workspace: "/workspace", image: "powerloom-sandbox:dev", toolchains: "" };

describe("restoring a solution that references a sibling repo (real Docker)", { skip: !enabled }, () => {
  const folder = mkdtempSync(join(tmpdir(), "ki020-"));

  before(() => {
    mkdirSync(join(folder, "app"));
    mkdirSync(join(folder, "shared"));
    writeFileSync(join(folder, "app", "App.sln"), solution([["App", "App.csproj", "1"], ["Lib", "..\\shared\\Lib.csproj", "2"]]));
    writeFileSync(join(folder, "app", "App.csproj"), project('<ProjectReference Include="..\\shared\\Lib.csproj" />'));
    writeFileSync(join(folder, "shared", "Lib.csproj"), project(""));
  });

  after(async () => {
    rmSync(folder, { recursive: true, force: true });
    await docker.getVolume(VOLUME).remove().catch(() => undefined);
  });

  const restoring = () => new PackageRestore(docker, config, new RestoreQueue(), VOLUME);
  const options = { credentials: [], hosts: [], additions: [] };

  it("fails when only the repo is sent: the solution lists a project outside the repo (MSB3202)", async () => {
    const answer = await restoring().restore(sandbox, { repo: "app", target: "App.sln" }, tarOf(folder, ["app"], folder), options, new AbortController().signal);

    assert.ok(answer.ok, answer.ok ? "" : answer.reason);
    assert.equal(answer.value.ok, false, JSON.stringify(answer.value));
    assert.match(answer.value.steps.map((step) => step.output).join("\n"), /MSB3202|NU1105|was not found/);
  });

  it("restores when the sibling repo comes in the same tar, beside the repo", async () => {
    const answer = await restoring().restore(sandbox, { repo: "app", target: "App.sln", siblings: ["shared"] }, tarOf(folder, ["app", "shared"], folder), options, new AbortController().signal);

    assert.ok(answer.ok, answer.ok ? "" : answer.reason);
    assert.equal(answer.value.ok, true, answer.value.steps.map((step) => step.output).join("\n"));
  });
});

function solution(projects: [string, string, string][]): string {
  const guid = (id: string) => `{${id.repeat(8)}-1111-1111-1111-111111111111}`;
  const entries = projects.flatMap(([name, file, id]) => [`Project("{9A19103F-16F7-4668-BE54-9A1E7A4F7556}") = "${name}", "${file}", "${guid(id)}"`, "EndProject"]);
  const configurations = projects.flatMap(([, , id]) => [`\t\t${guid(id)}.Debug|Any CPU.ActiveCfg = Debug|Any CPU`, `\t\t${guid(id)}.Debug|Any CPU.Build.0 = Debug|Any CPU`]);
  const global = ["Global", "\tGlobalSection(SolutionConfigurationPlatforms) = preSolution", "\t\tDebug|Any CPU = Debug|Any CPU", "\tEndGlobalSection", "\tGlobalSection(ProjectConfigurationPlatforms) = postSolution", ...configurations, "\tEndGlobalSection", "EndGlobal"];

  return ["", "Microsoft Visual Studio Solution File, Format Version 12.00", "# Visual Studio Version 17", ...entries, ...global, ""].join("\n");
}

function project(reference: string): string {
  return `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup><ItemGroup>${reference}</ItemGroup></Project>`;
}

// `members` of `root` as a tar; for the repo alone the tar holds the repo's own files (the layout of a repo's snapshot), else the folders side by side.
function tarOf(root: string, members: string[], base: string): Readable {
  const isAlone = members.length === 1;
  const args = isAlone ? ["-c", "-C", join(root, members[0]), "--", "."] : ["-c", "-C", base, "--", ...members];

  return Readable.from([spawnSync("tar", args, { maxBuffer: 64 * 1024 * 1024 }).stdout]);
}
