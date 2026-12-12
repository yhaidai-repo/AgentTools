import { hostname } from "node:os";
import type Docker from "dockerode";
import type { ContainerInfo } from "dockerode";
import { PORT_TAKEN, errorText, isConflict, isNotFound, statusOf } from "../sqllocal/dockerErrors";
import { HostPorts } from "../sqllocal/HostPorts";
import { firstPortThatStarts, hostPortCandidates } from "../sqllocal/hostPortCandidates";
import { ensureImage } from "../sqllocal/instanceImage";
import { instanceNetworkOf } from "../sqllocal/instanceNetwork";
import type { SqlHostAddress } from "../sqllocal/models/SqlHostAddress";
import type { SqlInstanceName } from "../sqllocal/models/SqlInstanceName";
import type { SqlLocalFailure } from "../sqllocal/models/SqlLocalFailure";
import type { SqlLocalOutcome } from "../sqllocal/models/SqlLocalOutcome";
import type { SqlPortWish } from "../sqllocal/models/SqlPortWish";
import { refuse, refuseTakenPort, succeed } from "../sqllocal/outcomes";
import { instanceOfLabel, labelValueOf } from "../sqllocal/sqlLocalNames";
import type { MongoContainerSpec } from "./models/MongoContainerSpec";
import type { MongoInstance } from "./models/MongoInstance";
import type { MongoLocalConfig } from "./models/MongoLocalConfig";
import { mongoContainerOptions, ownLabels } from "./mongoContainerOptions";
import { containerNameOf, containerNamesOf, dataVolumesOf, hostPortLabelKeyOf, labelKeyOf, vaultLabelKeyOf } from "./mongoLocalNames";

// A container is stopped with time to close Mongo's files cleanly, rather than killed.
const STOP_SECONDS = 30;
const PORT_SETTINGS = "MONGO_LOCAL_PORT_FIRST, MONGO_LOCAL_PORT_LAST";

// The Docker side of Local Mongo: starts, finds, lists, stops and removes the instances' containers and creates and removes
// their volume. Every lookup filters on the stack's powerloom.mongo-local label (led by its owner prefix), so a container
// without it is never seen, let alone touched.
export class MongoContainers {
  private readonly ports: HostPorts;

  constructor(
    private readonly docker: Docker,
    private readonly config: MongoLocalConfig,
    // The service's own container id, the way to find the network it is on when none is configured.
    private readonly ownHostname: string = hostname(),
  ) {
    this.ports = new HostPorts(docker);
  }

  /** The vault's instances, or every vault's when `vault` is null. */
  async list(vault: string | null): Promise<MongoInstance[]> {
    const { ownerPrefix } = this.config;
    const label = vault === null ? [labelKeyOf(ownerPrefix)] : [labelKeyOf(ownerPrefix), `${vaultLabelKeyOf(ownerPrefix)}=${vault}`];
    const containers = await this.docker.listContainers({ all: true, filters: { label } });

    return containers.flatMap((container) => instancesOf(ownerPrefix, container));
  }

  async find(instance: SqlInstanceName): Promise<SqlLocalOutcome<MongoInstance>> {
    const containers = await this.docker.listContainers({ all: true, filters: { label: [`${labelKeyOf(this.config.ownerPrefix)}=${labelValueOf(instance)}`] } });
    const found = containers.flatMap((container) => instancesOf(this.config.ownerPrefix, container))[0];

    return found ? succeed(found) : refuse(404, `No Local Mongo instance ${labelValueOf(instance)}: provision it first`);
  }

  /**
   * The hosts anything else may trust as a Mongo PowerLoom started: only a running container, only when its real name is
   * the one its label derives (a label alone proves nothing), with its address on the instances' network so that a lookup
   * can be held to it. A container without an address there is left out.
   */
  async runningHosts(): Promise<SqlHostAddress[]> {
    const network = await this.networkName();

    if (!network.ok) {
      return [];
    }

    const containers = await this.docker.listContainers({ filters: { label: [labelKeyOf(this.config.ownerPrefix)], status: ["running"] } });

    return containers.flatMap((container) => trustedHostOf(this.config.ownerPrefix, network.value, container));
  }

  /** Creates the volume and the container and starts it; the volume of an earlier instance of the name is picked up again. */
  async provision(instance: SqlInstanceName, memoryMb: number | undefined, wish: SqlPortWish): Promise<SqlLocalOutcome<MongoInstance>> {
    if ((await this.find(instance)).ok) {
      return refuse(409, `The Local Mongo instance ${labelValueOf(instance)} exists already`);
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

    const volume = await this.volumeToMount(instance);

    if (!volume.ok) {
      return volume;
    }

    await this.docker.createVolume({ Name: volume.value, Labels: ownLabels(this.config.ownerPrefix, instance) });

    const spec = { image: this.config.image, network: network.value, memoryMb: memoryMb ?? this.config.memoryMb, volume: volume.value, hostPort: null };
    const started = await firstPortThatStarts(ports.value, (hostPort) => this.startContainer(instance, { ...spec, hostPort }));

    return started.ok ? this.find(instance) : started;
  }

  /** Starts a stopped container or stops a running one; one that is in the state asked for is left as it is. */
  async setRunning(instance: SqlInstanceName, running: boolean): Promise<SqlLocalOutcome<MongoInstance>> {
    const found = await this.find(instance);

    if (!found.ok || (found.value.state === "running") === running) {
      return found;
    }

    const container = this.docker.getContainer(found.value.host);
    const changed = await (running ? this.startQuietly(container) : this.stopQuietly(container));

    return changed.ok ? this.find(instance) : changed;
  }

  /** Removes the container; its volume only with `withVolume`, and only when it carries this instance's label. */
  async remove(instance: SqlInstanceName, withVolume: boolean): Promise<SqlLocalOutcome<null>> {
    const found = await this.find(instance);

    if (!found.ok) {
      return found;
    }

    await this.docker.getContainer(found.value.host).remove({ force: true, v: false });

    if (withVolume) {
      await Promise.all(dataVolumesOf(this.config.ownerPrefix, instance).map((name) => this.removeVolumeOf(instance, name)));
    }

    return succeed(null);
  }

  private networkName(): Promise<SqlLocalOutcome<string>> {
    return instanceNetworkOf(this.docker, this.config.network, this.ownHostname, "MONGO_LOCAL_NETWORK");
  }

  private portsToTry(wish: SqlPortWish): Promise<SqlLocalOutcome<number[]>> {
    return hostPortCandidates(this.ports, { first: this.config.hostPortFirst, last: this.config.hostPortLast, settings: PORT_SETTINGS }, wish);
  }

  // A container with the name that isn't this instance's (a stranger's) is a conflict, never adopted.
  private async startContainer(instance: SqlInstanceName, spec: MongoContainerSpec): Promise<SqlLocalOutcome<null>> {
    try {
      const container = await this.docker.createContainer(mongoContainerOptions(this.config, instance, spec));

      await this.startOrDiscard(container, instance);

      return succeed(null);
    } catch (error) {
      return this.expectedFailure(error, instance, spec);
    }
  }

  private expectedFailure(error: unknown, instance: SqlInstanceName, spec: MongoContainerSpec): SqlLocalFailure {
    if (isConflict(error)) {
      return refuse(409, `A container named ${containerNameOf(this.config.ownerPrefix, instance)} exists already and is not a Local Mongo instance of ${labelValueOf(instance)}`);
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

  // A container that is started already answers 304.
  private async startQuietly(container: Docker.Container): Promise<SqlLocalOutcome<null>> {
    try {
      await container.start();

      return succeed(null);
    } catch (error) {
      return statusOf(error) === 304 ? succeed(null) : refuse(422, `The container could not be started (${errorText(error)})`);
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

  // The volume of an earlier instance of the name is picked up again, under its current or its legacy name, but only when its
  // labels say it is this instance's: a legacy name is shared by two instances, and the other's data must not be mounted.
  private async volumeToMount(instance: SqlInstanceName): Promise<SqlLocalOutcome<string>> {
    const [current, legacy] = dataVolumesOf(this.config.ownerPrefix, instance);
    const currentLabels = await volumeLabels(this.docker.getVolume(current));

    if (currentLabels !== null) {
      return this.isOwnVolume(instance, currentLabels) ? succeed(current) : refuse(409, `The volume ${current} exists and is not the data of the Local Mongo instance ${labelValueOf(instance)}`);
    }

    const legacyLabels = await volumeLabels(this.docker.getVolume(legacy));

    return succeed(legacyLabels !== null && this.isOwnVolume(instance, legacyLabels) ? legacy : current);
  }

  private isOwnVolume(instance: SqlInstanceName, labels: Record<string, string>): boolean {
    return labels[labelKeyOf(this.config.ownerPrefix)] === labelValueOf(instance);
  }

  // A volume that is gone has no labels, so it is not ours to remove.
  private async removeVolumeOf(instance: SqlInstanceName, name: string): Promise<void> {
    const volume = this.docker.getVolume(name);
    const labels = await volumeLabels(volume);

    if (labels !== null && this.isOwnVolume(instance, labels)) {
      await volume.remove();
    }
  }
}

function instancesOf(ownerPrefix: string, container: ContainerInfo): MongoInstance[] {
  const instance = instanceOfLabel(container.Labels?.[labelKeyOf(ownerPrefix)]);

  return instance ? [{ ...instance, host: nameOfContainer(ownerPrefix, instance, container) ?? containerNameOf(ownerPrefix, instance), state: container.State, createdAt: new Date(container.Created * 1000).toISOString(), hostPort: hostPortOf(ownerPrefix, container) }] : [];
}

function trustedHostOf(ownerPrefix: string, network: string, container: ContainerInfo): SqlHostAddress[] {
  const instance = instanceOfLabel(container.Labels?.[labelKeyOf(ownerPrefix)]);
  const host = (instance && nameOfContainer(ownerPrefix, instance, container)) || "";
  const address = container.NetworkSettings?.Networks?.[network]?.IPAddress ?? "";
  const isTrusted = host !== "" && container.State === "running" && address !== "";

  return isTrusted ? [{ host, address }] : [];
}

// The name the container really has, when it is one the instance's label derives (a label alone proves nothing).
function nameOfContainer(ownerPrefix: string, instance: SqlInstanceName, container: ContainerInfo): string | undefined {
  return containerNamesOf(ownerPrefix, instance).find((name) => (container.Names ?? []).includes(`/${name}`));
}

// The label, not Docker's port list: that is empty while the container is stopped.
function hostPortOf(ownerPrefix: string, container: ContainerInfo): number | null {
  const port = Number(container.Labels?.[hostPortLabelKeyOf(ownerPrefix)]);

  return Number.isInteger(port) && port > 0 ? port : null;
}

// null: there is no such volume.
async function volumeLabels(volume: Docker.Volume): Promise<Record<string, string> | null> {
  try {
    return (await volume.inspect()).Labels ?? {};
  } catch (error) {
    if (isNotFound(error)) {
      return null;
    }

    throw error;
  }
}
