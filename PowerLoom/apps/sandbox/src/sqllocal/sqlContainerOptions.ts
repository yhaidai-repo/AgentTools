import type { ContainerCreateOptions } from "dockerode";
import type { SqlInstanceName } from "./models/SqlInstanceName";
import type { SqlLocalConfig } from "./models/SqlLocalConfig";
import { BACKUP_FOLDER, DATA_FOLDER, SQL_LOCAL_LABEL, SQL_LOCAL_VAULT_LABEL, backupVolumeOf, containerNameOf, dataVolumeOf, labelValueOf } from "./sqlLocalNames";
import { sqlPasswordOf } from "./sqlPassword";

const MB = 1024 * 1024;

// A long-lived container on the shared network, reached by its name: no published port, so nothing outside Docker
// reaches it. Data and backups live in two named volumes that outlive the container.
export function sqlContainerOptions(config: SqlLocalConfig, instance: SqlInstanceName, network: string): ContainerCreateOptions {
  const name = containerNameOf(instance);

  return {
    name,
    Image: config.image,
    Env: ["ACCEPT_EULA=Y", "MSSQL_PID=Developer", `MSSQL_SA_PASSWORD=${sqlPasswordOf(config.token, name)}`],
    Labels: ownLabels(instance),
    HostConfig: {
      NetworkMode: network,
      RestartPolicy: { Name: "unless-stopped" },
      Memory: config.memoryMb * MB,
      MemorySwap: config.memoryMb * MB,
      Mounts: [
        { Type: "volume", Source: dataVolumeOf(instance), Target: DATA_FOLDER },
        { Type: "volume", Source: backupVolumeOf(instance), Target: BACKUP_FOLDER },
      ],
    },
  };
}

/** On the container and its volumes. */
export function ownLabels(instance: SqlInstanceName): Record<string, string> {
  return { [SQL_LOCAL_LABEL]: labelValueOf(instance), [SQL_LOCAL_VAULT_LABEL]: instance.vault };
}
