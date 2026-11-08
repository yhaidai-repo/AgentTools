import type { ContainerCreateOptions } from "dockerode";
import type { SqlInstanceName } from "./models/SqlInstanceName";
import type { SqlLocalConfig } from "./models/SqlLocalConfig";
import { BACKUP_FOLDER, DATA_FOLDER, backupVolumeOf, containerNameOf, dataVolumeOf, labelKeyOf, labelValueOf, vaultLabelKeyOf } from "./sqlLocalNames";
import { sqlPasswordOf } from "./sqlPassword";

const MB = 1024 * 1024;

// A long-lived container on the shared network, reached by its name: no published port, so nothing outside Docker
// reaches it. Data and backups live in two named volumes that outlive the container.
export function sqlContainerOptions(config: SqlLocalConfig, instance: SqlInstanceName, network: string, memoryMb = config.memoryMb): ContainerCreateOptions {
  const name = containerNameOf(config.ownerPrefix, instance);

  return {
    name,
    Image: config.image,
    Env: ["ACCEPT_EULA=Y", "MSSQL_PID=Developer", `MSSQL_SA_PASSWORD=${sqlPasswordOf(config.token, name)}`],
    Labels: ownLabels(config.ownerPrefix, instance),
    HostConfig: {
      NetworkMode: network,
      RestartPolicy: { Name: "unless-stopped" },
      Memory: memoryMb * MB,
      MemorySwap: memoryMb * MB,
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
