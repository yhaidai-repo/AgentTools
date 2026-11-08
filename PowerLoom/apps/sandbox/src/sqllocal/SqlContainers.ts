import { hostname } from "node:os";
import type Docker from "dockerode";
import type { ContainerInfo } from "dockerode";
import type { SqlInstance } from "./models/SqlInstance";
import type { SqlInstanceName } from "./models/SqlInstanceName";
import type { SqlLocalConfig } from "./models/SqlLocalConfig";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { refuse, succeed } from "./outcomes";
import { sqlContainerOptions, ownLabels } from "./sqlContainerOptions";
import { backupVolumeOf, containerNameOf, dataVolumeOf, instanceOfLabel, labelKeyOf, labelValueOf, vaultLabelKeyOf } from "./sqlLocalNames";

// The Docker side of Local SQL: starts, finds, lists and removes the instances' containers and volumes. Every lookup
// filters on the stack's powerloom.sql-local label (led by its owner prefix), so a container without it is never seen,
// let alone touched.
export class SqlContainers {
  constructor(
    private readonly docker: Docker,
    private readonly config: SqlLocalConfig,
    // The service's own container id, the way to find the network it is on when none is configured.
    private readonly ownHostname: string = hostname(),
  ) {}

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

  /** Creates the volumes and the container and starts it; the volumes of an earlier instance of the name are picked up again. */
  async provision(instance: SqlInstanceName, memoryMb?: number): Promise<SqlLocalOutcome<SqlInstance>> {
    if ((await this.find(instance)).ok) {
      return refuse(409, `The Local SQL instance ${labelValueOf(instance)} exists already`);
    }

    const network = await this.networkName();

    if (!network.ok) {
      return network;
    }

    await this.ensureImage();
    await this.createVolumes(instance);

    const started = await this.startContainer(instance, network.value, memoryMb ?? this.config.memoryMb);

    return started.ok ? this.find(instance) : started;
  }

  /** Removes the container; its two volumes only with `withVolumes`, and only when they carry this instance's label. */
  async remove(instance: SqlInstanceName, withVolumes: boolean): Promise<SqlLocalOutcome<null>> {
    const found = await this.find(instance);

    if (!found.ok) {
      return found;
    }

    await this.docker.getContainer(containerNameOf(this.config.ownerPrefix, instance)).remove({ force: true, v: false });

    if (withVolumes) {
      const { ownerPrefix } = this.config;

      await Promise.all([dataVolumeOf(ownerPrefix, instance), backupVolumeOf(ownerPrefix, instance)].map((volume) => this.removeVolumeOf(instance, volume)));
    }

    return succeed(null);
  }

  private async networkName(): Promise<SqlLocalOutcome<string>> {
    if (this.config.network) {
      return succeed(this.config.network);
    }

    try {
      const inspected = await this.docker.getContainer(this.ownHostname).inspect();
      const own = Object.keys(inspected.NetworkSettings?.Networks ?? {})[0];

      return own ? succeed(own) : refuse(422, "The sandbox service is on no Docker network: set SQL_LOCAL_NETWORK");
    } catch (error) {
      return refuse(422, `The sandbox service's own network could not be read (${errorText(error)}): set SQL_LOCAL_NETWORK`);
    }
  }

  private async ensureImage(): Promise<void> {
    if (await this.hasImage()) {
      return;
    }

    const progress = await this.docker.pull(this.config.image);

    await new Promise<void>((resolve, reject) => this.docker.modem.followProgress(progress, (error: Error | null) => error ? reject(error) : resolve()));
  }

  private async hasImage(): Promise<boolean> {
    try {
      await this.docker.getImage(this.config.image).inspect();

      return true;
    } catch (error) {
      if (isNotFound(error)) {
        return false;
      }

      throw error;
    }
  }

  private async createVolumes(instance: SqlInstanceName): Promise<void> {
    const { ownerPrefix } = this.config;
    const names = [dataVolumeOf(ownerPrefix, instance), backupVolumeOf(ownerPrefix, instance)];

    await Promise.all(names.map((name) => this.docker.createVolume({ Name: name, Labels: ownLabels(ownerPrefix, instance) })));
  }

  // A container with the name that isn't this instance's (another vault/name pair that reads alike, or a stranger's)
  // is a conflict, never adopted.
  private async startContainer(instance: SqlInstanceName, network: string, memoryMb: number): Promise<SqlLocalOutcome<null>> {
    try {
      const container = await this.docker.createContainer(sqlContainerOptions(this.config, instance, network, memoryMb));

      await this.startOrDiscard(container, instance);

      return succeed(null);
    } catch (error) {
      if (isConflict(error)) {
        return refuse(409, `A container named ${containerNameOf(this.config.ownerPrefix, instance)} exists already and is not a Local SQL instance of ${labelValueOf(instance)}`);
      }

      throw error;
    }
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

  return instance ? [{ ...instance, host: containerNameOf(ownerPrefix, instance), state: container.State, createdAt: new Date(container.Created * 1000).toISOString() }] : [];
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

function isNotFound(error: unknown): boolean {
  return (error as { statusCode?: number } | null)?.statusCode === 404;
}

function isConflict(error: unknown): boolean {
  return (error as { statusCode?: number } | null)?.statusCode === 409;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
