import type Docker from "dockerode";
import type { ContainerCreateOptions, HostConfig } from "dockerode";
import { COPIED_FILES_DIR, EXTRACTED_DIR, PACKAGES, SANDBOX_EXPIRES_LABEL, SANDBOX_LABEL, SANDBOX_OWNER_LABEL, SANDBOX_STACK_LABEL, WORKSPACE } from "@powerloom/sandbox";
import type { SandboxConfig } from "../models/SandboxConfig";
import type { SandboxContainerRole } from "../models/SandboxContainerRole";
import { OUTPUT_DIR } from "./commandScripts";
import { composeGroupLabels } from "./composeGroupLabels";

const MB = 1024 * 1024;
export const SANDBOX_USER = "1000:1000";
export const SANDBOX_HOME = "/home/sandbox";
export const RESTORE_WORK = "/work";

// A command builds from the packages restores put in the cache, never from a feed: NuGet takes the cache as its only
// source (MSBuild reads the variable as the RestoreSources property, over the repo's nuget.config), its audit, which
// needs a feed, stays off, and npm reads its cache only.
// No build server or compiler node stays behind a build: a process that outlives its call is what the runner's check before a skill or sub-agent (a process of an earlier
// command still running) denies on, and a server that keeps the memory of a build is not wanted in a sandbox that ends with its run.
const OFFLINE_ENV = [`RestoreSources=${PACKAGES}/nuget`, "NuGetAudit=false", "npm_config_offline=true", "MSBUILDDISABLENODEREUSE=1", "UseSharedCompilation=false", "DOTNET_CLI_USE_MSBUILD_SERVER=0"];

// NuGet keeps every downloaded .nupkg in an HTTP cache under $HOME, whose tmpfs is 256 MB: a cold restore of 311 MB
// ran out of space there (run 4414). The HTTP cache only repeats the extracted packages folder, so it, the plugins cache
// and the scratch folder live on /tmp for one container, bounded by tmpMb, rather than doubling the vault's cache.
export const NUGET_TMP = "/tmp/nuget";
const NUGET_SCRATCH_ENV = [`NUGET_HTTP_CACHE_PATH=${NUGET_TMP}/http-cache`, `NUGET_PLUGINS_CACHE_PATH=${NUGET_TMP}/plugins-cache`, `NUGET_SCRATCH=${NUGET_TMP}/scratch`];

// Hard size limits, which the workspace volume has none of (a few hundred bytes of bzip2 expand to gigabytes, and the volume shares the Docker host's disk): the
// folder a copied attachment lands in and the one it is extracted into are memory-backed filesystems of a fixed size (charged to the container's memory, gone with it),
// and no one file a command writes is larger than FILE_LIMIT_MB (RLIMIT_FSIZE, which the command's processes inherit). Both folders are noexec: nothing in them runs.
// A sandbox opened with no repo (`scratch`) holds nothing else, so all of its /workspace is such a filesystem too.
export const COPIED_FILES_MB = 160;
export const SCRATCH_MB = 512;
export const OUTPUT_MB = 128;
export const FILE_LIMIT_MB = 1024;
// .NET's W^X maps its JIT code through a file sized past that limit, so with it on every `dotnet test` and `dotnet exec`
// is killed by SIGXFSZ (exit 153; runs 7006 and 7071 each spent minutes finding the variable). Off, the runtime maps that
// memory directly; the sandbox's isolation, not W^X, is what contains the code it runs.
const FILE_LIMIT_ENV = ["DOTNET_EnableWriteXorExecute=0"];
const DATA_TMPFS = (megabytes: number) => `rw,nosuid,nodev,noexec,size=${megabytes}m,uid=1000,gid=1000,mode=700`;
// `exec`: a memory filesystem is noexec unless told otherwise, and a workspace is where an agent writes a script and runs it. The calls' output files get a filesystem of their
// own, so a workspace that is full (that is what the size is for) still lets the next command start, and be removed from.
const SCRATCH_WORKSPACE_TMPFS = `rw,exec,nosuid,nodev,size=${SCRATCH_MB}m,uid=1000,gid=1000,mode=755`;
const OUTPUT_TMPFS = `rw,noexec,nosuid,nodev,size=${OUTPUT_MB}m,uid=1000,gid=1000,mode=755`;

const TRUST_ALL_FOLDERS = ["GIT_CONFIG_COUNT=1", "GIT_CONFIG_KEY_0=safe.directory", "GIT_CONFIG_VALUE_0=*"];

// The isolation is the enforcement (user decision 2026-10-28): no network, nothing of the host or the runner (no env,
// no mounts but its own volumes), not root, a read-only root, no capabilities, no privilege gain, and hard limits.
// Nothing the caller sends reaches these options except the owner and the expiry, which are labels only, and the
// package cache's key, only as part of a volume name (packagesVolumeOf).
// `packages`: the packages volume (PackagesVolume), written by restores, read-only here.
// `worktree`: the mounts of the run's worktree (worktreeMounts), when it has one; git then trusts every folder (the volume's
// files belong to the runner's uid and to this one, and the root filesystem is read-only, so the setting comes by environment).
export function sandboxContainerOptions(config: SandboxConfig, image: string, packages: string, id: string, owner: string, expiresAt: Date, worktree: Docker.MountSettings[] = [], scratch = false): ContainerCreateOptions {
  const base = isolation(config);

  return {
    name: `powerloom-sandbox-${id}`,
    Image: image,
    Cmd: ["sleep", "infinity"],
    User: SANDBOX_USER,
    WorkingDir: WORKSPACE,
    Env: [...sandboxEnv(), ...OFFLINE_ENV, ...FILE_LIMIT_ENV, ...(worktree.length > 0 ? TRUST_ALL_FOLDERS : [])],
    Labels: labels(config, "sandbox-run", id, owner, expiresAt),
    NetworkDisabled: true,
    HostConfig: {
      ...base,
      NetworkMode: "none",
      Ulimits: [...(base.Ulimits ?? []), { Name: "fsize", Soft: FILE_LIMIT_MB * MB, Hard: FILE_LIMIT_MB * MB }],
      Tmpfs: { ...base.Tmpfs, ...dataFilesystems(scratch) },
      // An anonymous workspace volume, removed with the container and filled from the image's /workspace (owned by the
      // user), unless the sandbox has no repo and all of /workspace is memory; the packages volume read-only.
      Mounts: [...(scratch ? [] : [{ Type: "volume" as const, Source: "", Target: WORKSPACE }]), { Type: "volume", Source: packages, Target: PACKAGES, ReadOnly: true }, ...worktree],
    },
  };
}

// A restore's container (phase 3): the same isolation and the sandbox's image, but on the egress network (its only way
// out is the proxy, reached at `proxyUrl` with the restore's pass), with the repo's unchanged copy in its own volume and
// the sandbox's packages volume writable. Lives for one restore.
export function restoreContainerOptions(config: SandboxConfig, image: string, proxyUrl: string, packages: string, id: string, owner: string, expiresAt: Date): ContainerCreateOptions {
  return {
    name: `powerloom-restore-${id}-${Date.now()}`,
    Image: image,
    Cmd: ["sleep", "infinity"],
    User: SANDBOX_USER,
    WorkingDir: RESTORE_WORK,
    // NuGet checks package signatures' revocation over plain HTTP (CRL/OCSP), which the proxy refuses: offline mode
    // skips those calls instead of letting each one fail.
    Env: [...sandboxEnv(), "NUGET_CERT_REVOCATION_MODE=offline", `HTTPS_PROXY=${proxyUrl}`, `https_proxy=${proxyUrl}`, `HTTP_PROXY=${proxyUrl}`, `http_proxy=${proxyUrl}`, "NO_PROXY=localhost,127.0.0.1"],
    Labels: labels(config, "sandbox-restore", id, owner, expiresAt),
    HostConfig: {
      ...isolation(config),
      NetworkMode: config.egressNetwork ?? "none",
      Mounts: [{ Type: "volume", Source: "", Target: RESTORE_WORK }, { Type: "volume", Source: packages, Target: PACKAGES }],
    },
  };
}

function dataFilesystems(scratch: boolean): Record<string, string> {
  return { ...(scratch ? { [WORKSPACE]: SCRATCH_WORKSPACE_TMPFS, [OUTPUT_DIR]: OUTPUT_TMPFS } : {}), [COPIED_FILES_DIR]: DATA_TMPFS(COPIED_FILES_MB), [EXTRACTED_DIR]: DATA_TMPFS(SCRATCH_MB) };
}

function isolation(config: SandboxConfig): HostConfig {
  return {
    Init: true,
    ReadonlyRootfs: true,
    CapDrop: ["ALL"],
    SecurityOpt: ["no-new-privileges:true"],
    Privileged: false,
    NanoCpus: config.cpus * 1e9,
    Memory: config.memoryMb * MB,
    MemorySwap: config.memoryMb * MB,
    PidsLimit: config.pidsLimit,
    Ulimits: [{ Name: "nofile", Soft: 65536, Hard: 65536 }],
    Tmpfs: { "/tmp": `rw,nosuid,nodev,size=${config.tmpMb}m`, [SANDBOX_HOME]: "rw,nosuid,nodev,size=256m,uid=1000,gid=1000" },
    ...(config.runtime ? { Runtime: config.runtime } : {}),
  };
}

function labels(config: SandboxConfig, role: SandboxContainerRole, id: string, owner: string, expiresAt: Date): Record<string, string> {
  return { ...composeGroupLabels(config.composeProject, role), [SANDBOX_LABEL]: id, [SANDBOX_OWNER_LABEL]: owner, [SANDBOX_STACK_LABEL]: config.ownerPrefix, [SANDBOX_EXPIRES_LABEL]: expiresAt.toISOString() };
}

// The only environment a command sees: no variable of the service or the runner. Package caches point at the packages
// volume, so a build finds what its restore fetched without a network.
function sandboxEnv(): string[] {
  return [
    `HOME=${SANDBOX_HOME}`,
    "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/usr/share/dotnet",
    "LANG=C.UTF-8",
    "DOTNET_CLI_TELEMETRY_OPTOUT=1",
    "DOTNET_NOLOGO=1",
    "DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1",
    `NUGET_PACKAGES=${PACKAGES}/nuget`,
    ...NUGET_SCRATCH_ENV,
    `npm_config_cache=${PACKAGES}/npm`,
    "npm_config_update_notifier=false",
    `DENO_DIR=${PACKAGES}/deno`,
    "GIT_AUTHOR_NAME=PowerLoom agent",
    "GIT_AUTHOR_EMAIL=agent@powerloom.local",
    "GIT_COMMITTER_NAME=PowerLoom agent",
    "GIT_COMMITTER_EMAIL=agent@powerloom.local",
  ];
}
