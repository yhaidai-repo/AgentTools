import type { ContainerCreateOptions } from "dockerode";
import type { SqlContainerSpec } from "./models/SqlContainerSpec";
import type { SqlInstanceName } from "./models/SqlInstanceName";
import type { SqlLocalConfig } from "./models/SqlLocalConfig";
import { BACKUP_FOLDER, DATA_FOLDER, SQL_PORT, backupVolumeOf, containerNameOf, dataVolumeOf, hostPortLabelKeyOf, labelKeyOf, labelValueOf, vaultLabelKeyOf } from "./sqlLocalNames";
import { sqlPasswordOf } from "./sqlPassword";

export const MB = 1024 * 1024;
const LOOPBACK = "127.0.0.1";

// A long-lived container on the shared network, reached by its name. It publishes a port only when the spec has one, and
// then on the PC's loopback alone, so nothing beyond this PC reaches it. Data and backups live in two named volumes that
// outlive the container.
export function sqlContainerOptions(config: SqlLocalConfig, instance: SqlInstanceName, spec: SqlContainerSpec): ContainerCreateOptions {
  const name = containerNameOf(config.ownerPrefix, instance);

  return {
    name,
    Image: spec.image,
    Env: ["ACCEPT_EULA=Y", "MSSQL_PID=Developer", `MSSQL_SA_PASSWORD=${sqlPasswordOf(config.token, name)}`],
    Labels: containerLabels(config.ownerPrefix, instance, spec.hostPort),
    ...portOptions(spec.hostPort),
    HostConfig: {
      NetworkMode: spec.network,
      RestartPolicy: { Name: "unless-stopped" },
      Memory: spec.memoryMb * MB,
      MemorySwap: spec.memoryMb * MB,
      ...(spec.hostPort === null ? {} : { PortBindings: { [`${SQL_PORT}/tcp`]: [{ HostIp: LOOPBACK, HostPort: String(spec.hostPort) }] } }),
      Mounts: [
        { Type: "volume", Source: dataVolumeOf(config.ownerPrefix, instance), Target: DATA_FOLDER },
        { Type: "volume", Source: backupVolumeOf(config.ownerPrefix, instance), Target: BACKUP_FOLDER },
      ],
    },
  };
}

/** On the container and its volumes. */
export function ownLabels(ownerPrefix: string, instance: SqlInstanceName): Record<string, string> {
  return { [labelKeyOf(ownerPrefix)]: labelValueOf(instance), [vaultLabelKeyOf(ownerPrefix)]: instance.vault };
}

function containerLabels(ownerPrefix: string, instance: SqlInstanceName, hostPort: number | null): Record<string, string> {
  const labels = ownLabels(ownerPrefix, instance);

  return hostPort === null ? labels : { ...labels, [hostPortLabelKeyOf(ownerPrefix)]: String(hostPort) };
}

function portOptions(hostPort: number | null): Pick<ContainerCreateOptions, "ExposedPorts"> {
  return hostPort === null ? {} : { ExposedPorts: { [`${SQL_PORT}/tcp`]: {} } };
}
