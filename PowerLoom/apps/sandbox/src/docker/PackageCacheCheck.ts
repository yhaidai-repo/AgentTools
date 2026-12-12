import type Docker from "dockerode";
import type { ContainerCreateOptions } from "dockerode";
import { PACKAGES } from "@powerloom/sandbox";
import type { PackageCacheProbe } from "../models/PackageCacheProbe";
import type { SandboxConfig } from "../models/SandboxConfig";
import { ContainerExec } from "./ContainerExec";
import { DOCKER_CALL_MS, withinDeadline } from "./dockerDeadline";
import { deadlineAfter, underTimeout } from "./execDeadlines";
import { PACKAGE_CACHE_LABEL, isPackageCacheOfStack } from "./packagesVolume";
import { restoreContainerOptions } from "./sandboxContainerOptions";

// $2 is the idle days. `du -sk` because busybox's du has no -b; a file counts as used when written or read within the days.
const PROBE_SCRIPT = `if [ -n "$(find "$1" -type f \( -mtime -"$2" -o -atime -"$2" \) -print -quit 2>/dev/null)" ]; then echo used; else echo idle; fi; du -sk "$1" 2>/dev/null | cut -f1`;
// A cache of many gigabytes takes `du` minutes; one that takes longer is left alone until the next check.
const PROBE_LIMIT_MS = 5 * 60_000;
/** The sandbox label of the check's containers: they belong to no sandbox, and live for the minutes a probe takes. */
export const PROBE_ID = "cache-check";
const PROBE_TTL_MS = 15 * 60_000;
const KB_PER_GB = 1024 * 1024;

// The sandbox's registry, as far as the check needs it.
export interface PackageCacheUse {
  isPackagesVolumeOpen(name: string): boolean;
  readonly generalImage: string;
}

// The vaults' shared package caches only grow with every restore of new versions, outside the sandbox disk cap. This removes one nobody has used for
// `packageCacheIdleDays`, and resets (removes) one over `packageCacheMaxGb`, always only while no sandbox of its vault is open: the vault's next sandbox starts a new one.
export class PackageCacheCheck {
  private running: Promise<void> | null = null;

  constructor(
    private readonly docker: Docker,
    private readonly config: SandboxConfig,
    private readonly use: PackageCacheUse,
  ) {}

  /** Checks every cache of this stack, one at a time. A check that is still running is not started again. */
  run(): Promise<void> {
    this.running ??= this.checkAll().finally(() => {
      this.running = null;
    });

    return this.running;
  }

  private async checkAll(): Promise<void> {
    const listed = await withinDeadline(this.docker.listVolumes({ filters: { label: [PACKAGE_CACHE_LABEL] } }), DOCKER_CALL_MS, "listing the package caches");
    const names = (listed.Volumes ?? []).map((volume) => volume.Name).filter((name) => isPackageCacheOfStack(name, this.config.ownerPrefix));

    for (const name of names) {
      await this.checkQuietly(name);
    }
  }

  private async checkQuietly(name: string): Promise<void> {
    try {
      await this.check(name);
    } catch (error) {
      console.error(`checking the package cache ${name} failed:`, error);
    }
  }

  private async check(name: string): Promise<void> {
    if (this.use.isPackagesVolumeOpen(name)) {
      return;
    }

    const probe = await this.probe(name);
    const reason = probe === null ? null : this.removalReason(probe);

    // A sandbox of the vault may have opened while the cache was measured.
    if (reason === null || this.use.isPackagesVolumeOpen(name)) {
      return;
    }

    await withinDeadline(this.docker.getVolume(name).remove(), DOCKER_CALL_MS, `removing the package cache ${name}`);
    console.log(`removed the package cache ${name}: ${reason}`);
  }

  private removalReason(probe: PackageCacheProbe): string | null {
    if (probe.idle) {
      return `no file was used for ${this.config.packageCacheIdleDays} days`;
    }

    return probe.sizeKb > this.config.packageCacheMaxGb * KB_PER_GB ? `it holds ${Math.round(probe.sizeKb / KB_PER_GB)} GB, over ${this.config.packageCacheMaxGb} GB` : null;
  }

  // Null when it could not be looked into in time: nothing is decided about a cache nobody has measured.
  private async probe(volume: string): Promise<PackageCacheProbe | null> {
    const container = await withinDeadline(this.docker.createContainer(this.probeContainer(volume)), DOCKER_CALL_MS, "creating the package cache check container");

    try {
      await withinDeadline(container.start(), DOCKER_CALL_MS, "starting the package cache check container");

      const argv = underTimeout(["sh", "-c", PROBE_SCRIPT, "sh", PACKAGES, String(this.config.packageCacheIdleDays)], PROBE_LIMIT_MS);
      const result = await new ContainerExec(this.docker, container.id).run(argv, { deadlineMs: deadlineAfter(PROBE_LIMIT_MS), maxBytes: 4096 });

      return result.exitCode === 0 ? probeOf(result.stdout.toString("utf8")) : null;
    } finally {
      await withinDeadline(container.remove({ force: true, v: true }), DOCKER_CALL_MS, "removing the package cache check container");
    }
  }

  // A restore's container without its way out and with the cache read-only; its labels let the leftover sweep remove one that outlived a stop of the service.
  private probeContainer(volume: string): ContainerCreateOptions {
    const base = restoreContainerOptions({ ...this.config, egressNetwork: null }, this.use.generalImage, "", volume, PROBE_ID, PROBE_ID, new Date(Date.now() + PROBE_TTL_MS));

    return { ...base, name: `powerloom-${PROBE_ID}-${Date.now()}`, HostConfig: { ...base.HostConfig, Mounts: [{ Type: "volume", Source: volume, Target: PACKAGES, ReadOnly: true }] } };
  }
}

/** The probe script's two lines: `used` or `idle`, then the size in kilobytes; null for anything else. */
export function probeOf(output: string): PackageCacheProbe | null {
  const [state, size] = output.trim().split(/\s+/);
  const sizeKb = Number(size);

  return (state === "used" || state === "idle") && Number.isFinite(sizeKb) ? { idle: state === "idle", sizeKb } : null;
}
