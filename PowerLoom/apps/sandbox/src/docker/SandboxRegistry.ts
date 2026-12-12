import { randomBytes } from "node:crypto";
import type Docker from "dockerode";
import type { ContainerCreateOptions } from "dockerode";
import { SANDBOX_LABEL, SANDBOX_OWNER_LABEL, SANDBOX_STACK_LABEL, WORKSPACE, imageNamed, readImageCatalog, type OpenSandboxRequest, type SandboxImage, type SandboxSummary } from "@powerloom/sandbox";
import type { Outcome } from "../models/Outcome";
import type { SandboxConfig } from "../models/SandboxConfig";
import type { PackagesVolume } from "../models/PackagesVolume";
import { PACKAGE_CACHE_LABEL, packagesVolumeOf } from "./packagesVolume";
import { RestoreQueue } from "./RestoreQueue";
import { Sandbox } from "./Sandbox";
import { sandboxContainerOptions } from "./sandboxContainerOptions";
import { worktreeMounts } from "./worktreeMounts";

const TOOLCHAINS_LABEL = "powerloom.toolchains";
const MAX_TTL_MINUTES = 24 * 60;
const NOT_FOUND = 404;
// How many sandboxes that were stopped for their disk are remembered, to answer the agent's next call with the reason.
const REMEMBERED_STOPS = 50;

// The open sandboxes, in memory: the service removes every sandbox container of its stack at its start (removeLeftovers), so a
// container always has its entry here, and a sandbox never outlives its expiry (reap).
export class SandboxRegistry {
  private readonly sandboxes = new Map<string, Sandbox>();
  // What each image holds, from its label: read once per image.
  private readonly toolchains = new Map<string, string>();
  private readonly catalog: SandboxImage[];
  private readonly restores = new RestoreQueue();
  // The sandboxes the disk guard stopped, by id: what the next call on one of them is told.
  private readonly stopped = new Map<string, string>();

  constructor(
    private readonly docker: Docker,
    private readonly config: SandboxConfig,
  ) {
    this.catalog = readImageCatalog(config.imageCatalogPath ?? undefined);
  }

  /** Refused for an image name the catalog doesn't have: the caller never names a Docker image itself. */
  async open(request: OpenSandboxRequest): Promise<Outcome<Sandbox>> {
    const image = imageNamed(this.catalog, request.image ?? "");

    if (!image) {
      return { ok: false, reason: `The vault's sandbox image "${request.image}" is not in the image catalog (${this.catalog.map((entry) => entry.name).join(", ")}): pick one in Configuration → Agents → Sandbox` };
    }

    const mounts = request.worktree ? worktreeMounts(this.config, request.worktree) : { ok: true as const, value: [] };

    if (!mounts.ok) {
      return mounts;
    }

    return this.start(request, image, mounts.value);
  }

  private async start(request: OpenSandboxRequest, image: SandboxImage, worktree: Docker.MountSettings[]): Promise<Outcome<Sandbox>> {
    const id = randomBytes(6).toString("hex");
    const expiresAt = new Date(Date.now() + Math.min(request.ttlMinutes, MAX_TTL_MINUTES) * 60_000);
    const packages = packagesVolumeOf(id, request.packageCache, this.config.ownerPrefix);

    const toolchains = await this.toolchainsOf(image);

    await this.createPackagesVolume(packages, id, request);

    const containerId = await this.startContainer(sandboxContainerOptions(this.config, image.image, packages.name, id, request.owner, expiresAt, worktree, request.scratch === true), packages);
    const info = { id, owner: request.owner, expiresAt: expiresAt.toISOString(), workspace: WORKSPACE, image: image.image, toolchains };
    const sandbox: Sandbox = new Sandbox(info, containerId, packages, this.docker, this.config, this.restores, request.worktree ?? null, (reason) => this.stopForDisk(sandbox, reason));

    this.sandboxes.set(id, sandbox);

    return { ok: true, value: sandbox };
  }

  // A container that cannot be created or started (a mount that is missing or escapes its volume) is removed with its cache, not left behind.
  private async startContainer(options: ContainerCreateOptions, packages: PackagesVolume): Promise<string> {
    let containerId: string | null = null;

    try {
      const container = await this.docker.createContainer(options);

      containerId = container.id;
      await container.start();

      return container.id;
    } catch (error) {
      await this.discard(containerId, packages);
      throw error;
    }
  }

  // Cleaning up must not hide the failure that made it necessary.
  private async discard(containerId: string | null, packages: PackagesVolume): Promise<void> {
    if (containerId !== null) {
      await this.docker.getContainer(containerId).remove({ force: true, v: true }).catch((error) => console.error("removing the container of a sandbox that failed to start failed:", error));
    }

    await this.removeOwnPackages(packages).catch((error) => console.error("removing the packages of a sandbox that failed to start failed:", error));
  }

  // Creating a shared cache that exists already gives the existing one: the vault's next sandbox finds its packages.
  private async createPackagesVolume(packages: PackagesVolume, id: string, request: OpenSandboxRequest): Promise<void> {
    const labels: Record<string, string> = packages.shared ? { [PACKAGE_CACHE_LABEL]: request.packageCache ?? "" } : { [SANDBOX_LABEL]: id, [SANDBOX_OWNER_LABEL]: request.owner, [SANDBOX_STACK_LABEL]: this.config.ownerPrefix };

    await this.docker.createVolume({ Name: packages.name, Labels: labels });
  }

  find(id: string): Outcome<Sandbox> {
    const stopReason = this.stopped.get(id);

    if (stopReason !== undefined) {
      return { ok: false, reason: stopReason };
    }

    const sandbox = this.sandboxes.get(id);

    return sandbox ? { ok: true, value: sandbox } : { ok: false, reason: `No sandbox ${id}: it was closed, it expired, or the sandbox service restarted. Open a new one with sandbox_open.` };
  }

  list(ownerPrefix: string): SandboxSummary[] {
    return [...this.sandboxes.values()].filter(({ info }) => info.owner.startsWith(ownerPrefix) && !this.stopped.has(info.id)).map(({ info }) => ({ id: info.id, owner: info.owner, expiresAt: info.expiresAt }));
  }

  /** Removes the sandboxes `isGone` picks; returns the owners of those that are gone. One whose container could not be removed stays in the registry (the reaper
   *  and the next call try again) and is not in the answer. */
  async removeWhere(isGone: (sandbox: Sandbox) => boolean): Promise<string[]> {
    const picked = [...this.sandboxes.values()].filter(isGone);
    const owners: string[] = [];

    for (const sandbox of picked) {
      if ((await this.remove(sandbox)).ok) {
        owners.push(sandbox.info.owner);
      }
    }

    return owners;
  }

  /** The disk guard's way out: the container is killed through Docker (a process inside it cannot be told apart from the ones the guard must not miss, and may not even be able to
   *  fork), then the sandbox is removed as any other. The next call on its id is told why. The guard is still watching when the removal fails, and tries again. */
  async stopForDisk(sandbox: Sandbox, reason: string): Promise<void> {
    // Remembered before the removal: Docker takes seconds to delete a full volume, and a call arriving meanwhile must be told why, not that the container is missing.
    // It stays when the removal fails: the sandbox is condemned, and the guard tries again.
    this.rememberStop(sandbox.info.id, `The sandbox ${sandbox.info.id} was stopped and removed because ${reason}; everything in it is gone. Open a new one with sandbox_open, and keep what it holds under the cap.`);

    await this.kill(sandbox);

    await this.remove(sandbox);
  }

  /** Removes one sandbox. It fails, and the sandbox stays registered, when Docker could not remove its container: its processes may still be running. */
  removeSandbox(sandbox: Sandbox): Promise<Outcome<string>> {
    return this.remove(sandbox);
  }

  reap(): Promise<string[]> {
    return this.removeWhere((sandbox) => sandbox.isExpired);
  }

  /**
   * At the service's start: containers of an earlier start have no sessions or entry here any more. Only this stack's:
   * another stack's service on the same Docker host keeps its sandboxes (their stack label is another prefix).
   */
  async removeLeftovers(): Promise<number> {
    const listed = await this.docker.listContainers({ all: true, filters: { label: [SANDBOX_LABEL] } });
    const containers = listed.filter((container) => this.isOwnStack(container.Labels));

    let removedContainers = 0;

    for (const container of containers) {
      const owner = container.Labels[SANDBOX_OWNER_LABEL] ?? "unknown";

      if (await this.removedLeftover(`the leftover sandbox of ${owner}`, () => this.docker.getContainer(container.Id).remove({ force: true, v: true }))) {
        removedContainers++;
      }
    }

    const volumes = ((await this.docker.listVolumes({ filters: { label: [SANDBOX_LABEL] } })).Volumes ?? []).filter((volume) => this.isOwnStack(volume.Labels));

    for (const volume of volumes) {
      await this.removedLeftover(`the leftover volume ${volume.Name}`, () => this.docker.getVolume(volume.Name).remove());
    }

    return removedContainers;
  }

  // One leftover that cannot be removed must not stop the service from starting: it is logged, and the rest go on.
  private async removedLeftover(what: string, remove: () => Promise<unknown>): Promise<boolean> {
    try {
      await remove();
      console.log(`removed ${what}`);

      return true;
    } catch (error) {
      console.error(`removing ${what} failed:`, error);

      return false;
    }
  }

  /** This stack's running sandbox containers: their memory and CPU go into the performance history (KI-038). */
  async runningContainerIds(): Promise<string[]> {
    const listed = await this.docker.listContainers({ filters: { label: [SANDBOX_LABEL], status: ["running"] } });

    return listed.filter((container) => this.isOwnStack(container.Labels)).map((container) => container.Id);
  }

  // What was made before the stack label existed has none, and belongs to the stack without a prefix (the live one).
  private isOwnStack(labels: Record<string, string> | null | undefined): boolean {
    return (labels?.[SANDBOX_STACK_LABEL] ?? "") === this.config.ownerPrefix;
  }

  // The entry goes only once the container is gone (one that is already gone counts): a container that could not be removed keeps running, and an entry that
  // was deleted anyway would hide it from the reaper and from every later call.
  private async remove(sandbox: Sandbox): Promise<Outcome<string>> {
    sandbox.commands.closeSessions();
    sandbox.commands.suspendWatching();

    try {
      await this.docker.getContainer(sandbox.containerId).remove({ force: true, v: true });
    } catch (error) {
      if ((error as { statusCode?: number }).statusCode !== NOT_FOUND) {
        console.error(`removing the sandbox of ${sandbox.info.owner} failed:`, error);
        sandbox.commands.resumeWatching();

        return { ok: false, reason: `The sandbox's container could not be removed (${error instanceof Error ? error.message : String(error)}); its processes may still be running.` };
      }
    }

    this.sandboxes.delete(sandbox.info.id);
    await this.removeOwnPackages(sandbox.packagesVolume).catch((error) => console.error(`removing the packages of the sandbox of ${sandbox.info.owner} failed:`, error));

    return { ok: true, value: sandbox.info.owner };
  }

  private async kill(sandbox: Sandbox): Promise<void> {
    try {
      await this.docker.getContainer(sandbox.containerId).kill();
    } catch (error) {
      console.error(`killing the sandbox of ${sandbox.info.owner} failed (it is removed next):`, error);
    }
  }

  private rememberStop(id: string, reason: string): void {
    this.stopped.set(id, reason);

    if (this.stopped.size > REMEMBERED_STOPS) {
      this.stopped.delete(this.stopped.keys().next().value as string);
    }
  }

  // A shared cache stays for the vault's next sandbox; it is in use while another of its sandboxes is open.
  private async removeOwnPackages(packages: PackagesVolume): Promise<void> {
    if (!packages.shared) {
      await this.docker.getVolume(packages.name).remove();
    }
  }

  // The image's own label, else the catalog's description.
  private async toolchainsOf(image: SandboxImage): Promise<string> {
    if (!this.toolchains.has(image.image)) {
      const inspected = await this.docker.getImage(image.image).inspect();

      this.toolchains.set(image.image, inspected.Config?.Labels?.[TOOLCHAINS_LABEL] ?? image.description);
    }

    return this.toolchains.get(image.image) ?? image.description;
  }
}
