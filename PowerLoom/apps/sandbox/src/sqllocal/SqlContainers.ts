import { hostname } from "node:os";
import type Docker from "dockerode";
import type { ContainerInfo, ContainerInspectInfo } from "dockerode";
import { PORT_TAKEN, errorText, isConflict, isNotFound, statusOf } from "./dockerErrors";
import { HostPorts } from "./HostPorts";
import { firstPortThatStarts, hostPortCandidates } from "./hostPortCandidates";
import { ensureImage } from "./instanceImage";
import { instanceNetworkOf } from "./instanceNetwork";
import type { SqlContainerSpec } from "./models/SqlContainerSpec";
import type { SqlHostAddress } from "./models/SqlHostAddress";
import type { SqlInstance } from "./models/SqlInstance";
import type { SqlInstanceName } from "./models/SqlInstanceName";
import type { SqlLocalConfig } from "./models/SqlLocalConfig";
import type { SqlLocalFailure } from "./models/SqlLocalFailure";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import type { SqlPortChange } from "./models/SqlPortChange";
import type { SqlPortWish } from "./models/SqlPortWish";
import { refuse, refuseTakenPort, succeed } from "./outcomes";
import { MB, sqlContainerOptions, ownLabels } from "./sqlContainerOptions";
import { backupVolumeOf, containerNameOf, dataVolumeOf, hostPortLabelKeyOf, instanceOfLabel, labelKeyOf, labelValueOf, vaultLabelKeyOf } from "./sqlLocalNames";

// A container is stopped with time to shut SQL Server down cleanly, rather than killed.
const STOP_SECONDS = 60;
const NO_NETWORK_MODES = new Set(["", "default", "bridge"]);

// The Docker side of Local SQL: starts, finds, lists, removes and recreates (to add a host port) the instances' containers,
// and creates and removes their volumes. Every lookup filters on the stack's powerloom.sql-local label (led by its owner
// prefix), so a container without it is never seen, let alone touched.
export class SqlContainers {
  private readonly ports: HostPorts;

  constructor(
    private readonly docker: Docker,
    private readonly config: SqlLocalConfig,
    // The service's own container id, the way to find the network it is on when none is configured.
    private readonly ownHostname: string = hostname(),
  ) {
    this.ports = new HostPorts(docker);
  }

  /** The vault's instances, or every vault's when `vault` is null. */
  async list(vault: string | null): Promise<SqlInstance[]> {
    const { ownerPrefix } = this.config;
    const label = vault === null ? [labelKeyOf(ownerPrefix)] : [labelKeyOf(ownerPrefix), `${vaultLabelKeyOf(ownerPrefix)}=${vault}`];
    const containers = await this.docker.listContainers({ all: true, filters: { label } });

    return containers.flatMap((container) => instancesOf(this.config.ownerPrefix, container));
  }

  async find(instance: SqlInstanceName): Promise<SqlLocalOutcome<SqlInstance>> {
    const containers = await this.docker.listContainers({ all: true, filters: { label: [`${labelKeyOf(this.config.ownerPrefix)}=${labelValueOf(instance)}`] } });
    const found = containers.flatMap((container) => instancesOf(this.config.ownerPrefix, container))[0];

    return found ? succeed(found) : refuse(404, `No Local SQL instance ${labelValueOf(instance)}: provision it first`);
  }

  /**
   * The hosts anything else may trust as a SQL Server PowerLoom started, apart from the list above: only a running
   * container, only when its real name is the one its label derives (a label alone proves nothing: a stopped container, or a
   * name Docker's DNS doesn't answer, would fall through to the host's resolver), with its address on the instances' network
   * so that a lookup can be held to it. A container without an address there is left out.
   */
  async runningHosts(): Promise<SqlHostAddress[]> {
    const network = await this.networkName();

    if (!network.ok) {
      return [];
    }

    const containers = await this.docker.listContainers({ filters: { label: [labelKeyOf(this.config.ownerPrefix)], status: ["running"] } });

    return containers.flatMap((container) => trustedHostOf(this.config.ownerPrefix, network.value, container));
  }

  /** Creates the volumes and the container and starts it; the volumes of an earlier instance of the name are picked up again. `wish`: the host port to publish (see SqlPortWish). */
  async provision(instance: SqlInstanceName, memoryMb: number | undefined, wish: SqlPortWish): Promise<SqlLocalOutcome<SqlInstance>> {
    if ((await this.find(instance)).ok) {
      return refuse(409, `The Local SQL instance ${labelValueOf(instance)} exists already`);
    }

    const network = await this.networkName();
    const ports = await this.portsToTry(wish);

    if (!network.ok) {
      return network;
    }

    if (!ports.ok) {
      return ports;
    }

    await ensureImage(this.docker, this.config.image);
    await this.createVolumes(instance);

    const spec = { image: this.config.image, network: network.value, memoryMb: memoryMb ?? this.config.memoryMb, hostPort: null, running: true };
    const started = await this.startOnFirstPort(instance, spec, ports.value);

    return started.ok ? this.find(instance) : started;
  }

  /**
   * Gives a container a host port: it is stopped, removed and created again with the image (the same build, by its id),
   * memory limit and network it had, on the same named volumes, so data and backups stay. A container that has a port
   * already is left alone unless another port is named. It is left running if it was running and stopped if it was stopped.
   * Whatever goes wrong with the new container, the old one is created again as it was; the failure says whether that worked.
   */
  async publishPort(instance: SqlInstanceName, wish: SqlPortWish): Promise<SqlLocalOutcome<SqlPortChange>> {
    const found = await this.find(instance);

    if (!found.ok) {
      return found;
    }

    const previousHostPort = found.value.hostPort;

    if (previousHostPort !== null && (wish.hostPort === undefined || wish.hostPort === previousHostPort)) {
      return succeed({ instance: found.value, previousHostPort, recreated: false });
    }

    const ports = await this.portsToTry(wish);
    const before = await this.specOf(instance, found.value);

    if (!ports.ok) {
      return ports;
    }

    if (!before.ok) {
      return before;
    }

    const recreated = await this.recreate(instance, before.value, ports.value);
    const now = recreated.ok ? await this.find(instance) : recreated;

    return now.ok ? succeed({ instance: now.value, previousHostPort, recreated: true }) : now;
  }

  /** Removes the container; its two volumes only with `withVolumes`, and only when they carry this instance's label. */
  async remove(instance: SqlInstanceName, withVolumes: boolean): Promise<SqlLocalOutcome<null>> {
    const found = await this.find(instance);

    if (!found.ok) {
      return found;
    }

    await this.removeContainerIfPresent(instance);

    if (withVolumes) {
      const { ownerPrefix } = this.config;

      await Promise.all([dataVolumeOf(ownerPrefix, instance), backupVolumeOf(ownerPrefix, instance)].map((volume) => this.removeVolumeOf(instance, volume)));
    }

    return succeed(null);
  }

  private networkName(): Promise<SqlLocalOutcome<string>> {
    return instanceNetworkOf(this.docker, this.config.network, this.ownHostname, "SQL_LOCAL_NETWORK");
  }

  private async createVolumes(instance: SqlInstanceName): Promise<void> {
    const { ownerPrefix } = this.config;
    const names = [dataVolumeOf(ownerPrefix, instance), backupVolumeOf(ownerPrefix, instance)];

    await Promise.all(names.map((name) => this.docker.createVolume({ Name: name, Labels: ownLabels(ownerPrefix, instance) })));
  }

  private portsToTry(wish: SqlPortWish): Promise<SqlLocalOutcome<number[]>> {
    return hostPortCandidates(this.ports, { first: this.config.hostPortFirst, last: this.config.hostPortLast, settings: "SQL_LOCAL_PORT_FIRST, SQL_LOCAL_PORT_LAST" }, wish);
  }

  private startOnFirstPort(instance: SqlInstanceName, spec: SqlContainerSpec, ports: number[]): Promise<SqlLocalOutcome<null>> {
    return firstPortThatStarts(ports, (hostPort) => this.startContainer(instance, { ...spec, hostPort }));
  }

  // A container with the name that isn't this instance's (another vault/name pair that reads alike, or a stranger's)
  // is a conflict, never adopted.
  private async startContainer(instance: SqlInstanceName, spec: SqlContainerSpec): Promise<SqlLocalOutcome<null>> {
    try {
      const container = await this.docker.createContainer(sqlContainerOptions(this.config, instance, spec));

      if (spec.running) {
        await this.startOrDiscard(container, instance);
      }

      return succeed(null);
    } catch (error) {
      return this.expectedFailure(error, instance, spec);
    }
  }

  private expectedFailure(error: unknown, instance: SqlInstanceName, spec: SqlContainerSpec): SqlLocalFailure {
    if (isConflict(error)) {
      return refuse(409, `A container named ${containerNameOf(this.config.ownerPrefix, instance)} exists already and is not a Local SQL instance of ${labelValueOf(instance)}`);
    }

    if (spec.hostPort !== null && PORT_TAKEN.test(errorText(error))) {
      return refuseTakenPort(spec.hostPort);
    }

    throw error;
  }

  // A container that was created and won't start would answer "exists" to the next provision.
  private async startOrDiscard(container: Docker.Container, instance: SqlInstanceName): Promise<void> {
    try {
      await container.start();
    } catch (error) {
      await this.docker.getContainer(containerNameOf(this.config.ownerPrefix, instance)).remove({ force: true, v: false });

      throw error;
    }
  }

  private async recreate(instance: SqlInstanceName, before: SqlContainerSpec, ports: number[]): Promise<SqlLocalOutcome<null>> {
    const removed = await this.stopAndRemove(instance, before.running);

    if (!removed.ok) {
      return removed;
    }

    const started = await this.startNewGuarded(instance, before, ports);

    return started.ok ? started : this.startAsBefore(instance, before, started);
  }

  // Whatever the new container does (a refused port, an error of Docker), the caller gets a failure to answer, not a throw.
  private async startNewGuarded(instance: SqlInstanceName, before: SqlContainerSpec, ports: number[]): Promise<SqlLocalOutcome<null>> {
    try {
      return await this.startOnFirstPort(instance, before, ports);
    } catch (error) {
      return refuse(422, `The new container could not be started (${errorText(error)})`);
    }
  }

  private async startAsBefore(instance: SqlInstanceName, before: SqlContainerSpec, failure: SqlLocalFailure): Promise<SqlLocalOutcome<null>> {
    const restored = await this.startOldGuarded(instance, before);

    if (restored.ok) {
      return { ...failure, reason: `${failure.reason}. The old container was created again as it was (${before.running ? "running" : "stopped"}, ${oldPortText(before.hostPort)}): nothing changed.` };
    }

    return refuse(422, `${failure.reason}. The old container could NOT be created again either (${restored.reason}): the server is not running and has no container. Its data and backups are still on their volumes: sql_local_provision with the same name starts it again.`);
  }

  private async startOldGuarded(instance: SqlInstanceName, before: SqlContainerSpec): Promise<SqlLocalOutcome<null>> {
    try {
      return await this.startContainer(instance, before);
    } catch (error) {
      return refuse(422, errorText(error));
    }
  }

  // A failure is an answer, not a throw: the container is then left as it is, or stopped, and the text says which.
  private async stopAndRemove(instance: SqlInstanceName, isRunning: boolean): Promise<SqlLocalOutcome<null>> {
    const container = this.docker.getContainer(containerNameOf(this.config.ownerPrefix, instance));
    const stopped = isRunning ? await this.stopQuietly(container) : succeed(null);

    if (!stopped.ok) {
      return stopped;
    }

    try {
      await container.remove({ force: true, v: false });

      return succeed(null);
    } catch (error) {
      return refuse(422, `The container was stopped but could not be removed (${errorText(error)}); it was left as it is`);
    }
  }

  // A container that is stopped already answers 304.
  private async stopQuietly(container: Docker.Container): Promise<SqlLocalOutcome<null>> {
    try {
      await container.stop({ t: STOP_SECONDS });

      return succeed(null);
    } catch (error) {
      return statusOf(error) === 304 ? succeed(null) : refuse(422, `The container could not be stopped (${errorText(error)}): nothing was changed`);
    }
  }

  // The container as it is now: its image by id (the same build comes back, whatever the tag points at today), memory
  // limit, network and whether it runs.
  private async specOf(instance: SqlInstanceName, found: SqlInstance): Promise<SqlLocalOutcome<SqlContainerSpec>> {
    const inspected = await this.docker.getContainer(containerNameOf(this.config.ownerPrefix, instance)).inspect();
    const network = await this.networkOf(inspected);

    if (!network.ok) {
      return network;
    }

    return succeed({ image: imageOf(inspected, this.config.image), network: network.value, memoryMb: this.memoryMbOf(inspected), hostPort: found.hostPort, running: found.state === "running" });
  }

  private async networkOf(inspected: ContainerInspectInfo): Promise<SqlLocalOutcome<string>> {
    const mode = inspected.HostConfig?.NetworkMode ?? "";

    return NO_NETWORK_MODES.has(mode) ? this.networkName() : succeed(mode);
  }

  private memoryMbOf(inspected: ContainerInspectInfo): number {
    const bytes = inspected.HostConfig?.Memory ?? 0;

    return bytes > 0 ? Math.round(bytes / MB) : this.config.memoryMb;
  }

  // Another remove, or the user, can take the container away between the lookup and this call.
  private async removeContainerIfPresent(instance: SqlInstanceName): Promise<void> {
    try {
      await this.docker.getContainer(containerNameOf(this.config.ownerPrefix, instance)).remove({ force: true, v: false });
    } catch (error) {
      if (!isNotFound(error)) {
        throw error;
      }
    }
  }

  private async removeVolumeOf(instance: SqlInstanceName, name: string): Promise<void> {
    const volume = this.docker.getVolume(name);
    const labels = await volumeLabels(volume);

    if (labels[labelKeyOf(this.config.ownerPrefix)] === labelValueOf(instance)) {
      await volume.remove();
    }
  }
}

function instancesOf(ownerPrefix: string, container: ContainerInfo): SqlInstance[] {
  const instance = instanceOfLabel(container.Labels?.[labelKeyOf(ownerPrefix)]);

  return instance ? [{ ...instance, host: containerNameOf(ownerPrefix, instance), state: container.State, createdAt: new Date(container.Created * 1000).toISOString(), hostPort: hostPortOf(ownerPrefix, container) }] : [];
}

function trustedHostOf(ownerPrefix: string, network: string, container: ContainerInfo): SqlHostAddress[] {
  const instance = instanceOfLabel(container.Labels?.[labelKeyOf(ownerPrefix)]);
  const host = instance ? containerNameOf(ownerPrefix, instance) : "";
  const address = container.NetworkSettings?.Networks?.[network]?.IPAddress ?? "";
  const isTrusted = host !== "" && container.State === "running" && (container.Names ?? []).includes(`/${host}`) && address !== "";

  return isTrusted ? [{ host, address }] : [];
}

// The label, not Docker's port list: that is empty while the container is stopped.
function hostPortOf(ownerPrefix: string, container: ContainerInfo): number | null {
  const port = Number(container.Labels?.[hostPortLabelKeyOf(ownerPrefix)]);

  return Number.isInteger(port) && port > 0 ? port : null;
}

function oldPortText(hostPort: number | null): string {
  return hostPort === null ? "without a port" : `with its old port ${hostPort}`;
}

function imageOf(inspected: ContainerInspectInfo, fallback: string): string {
  return inspected.Image || inspected.Config?.Image || fallback;
}

// A volume that is gone has no labels, so it is not ours to remove.
async function volumeLabels(volume: Docker.Volume): Promise<Record<string, string>> {
  try {
    return (await volume.inspect()).Labels ?? {};
  } catch (error) {
    if (isNotFound(error)) {
      return {};
    }

    throw error;
  }
}
