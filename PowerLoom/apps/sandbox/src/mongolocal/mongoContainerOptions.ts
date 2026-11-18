import type { ContainerCreateOptions } from "dockerode";
import type { SqlInstanceName } from "../sqllocal/models/SqlInstanceName";
import { labelValueOf } from "../sqllocal/sqlLocalNames";
import type { MongoContainerSpec } from "./models/MongoContainerSpec";
import type { MongoLocalConfig } from "./models/MongoLocalConfig";
import { DATA_FOLDER, MONGO_PORT, MONGO_USER, REPLICA_SET, containerNameOf, dataVolumeOf, hostPortLabelKeyOf, labelKeyOf, vaultLabelKeyOf } from "./mongoLocalNames";
import { mongoKeyFileOf, mongoPasswordOf } from "./mongoSecrets";

export const MB = 1024 * 1024;
const LOOPBACK = "127.0.0.1";
const KEY_FILE = "/tmp/mongo-keyfile";

// With authentication and a replica set mongod needs a key file owned by its user and closed to others, so it is written
// when the container starts (from the environment, as the SQL password is) before the image's own entrypoint runs mongod
// as a one-node replica set. On the first start that entrypoint creates the root user from the environment.
const START_SCRIPT = `printf '%s' "$MONGO_KEYFILE" > ${KEY_FILE} && chmod 400 ${KEY_FILE} && chown mongodb:mongodb ${KEY_FILE} && exec docker-entrypoint.sh mongod --replSet ${REPLICA_SET} --keyFile ${KEY_FILE} --bind_ip_all`;

// A long-lived container on the shared network, reached by its name. It publishes a port only when the spec has one, and
// then on the PC's loopback alone. Data lives in one named volume that outlives the container.
export function mongoContainerOptions(config: MongoLocalConfig, instance: SqlInstanceName, spec: MongoContainerSpec): ContainerCreateOptions {
  const name = containerNameOf(config.ownerPrefix, instance);

  return {
    name,
    Image: spec.image,
    Entrypoint: ["sh", "-c", START_SCRIPT],
    Env: [`MONGO_INITDB_ROOT_USERNAME=${MONGO_USER}`, `MONGO_INITDB_ROOT_PASSWORD=${mongoPasswordOf(config.token, name)}`, `MONGO_KEYFILE=${mongoKeyFileOf(config.token, name)}`],
    Labels: containerLabels(config.ownerPrefix, instance, spec.hostPort),
    ...(spec.hostPort === null ? {} : { ExposedPorts: { [`${MONGO_PORT}/tcp`]: {} } }),
    HostConfig: {
      NetworkMode: spec.network,
      RestartPolicy: { Name: "unless-stopped" },
      Memory: spec.memoryMb * MB,
      MemorySwap: spec.memoryMb * MB,
      ...(spec.hostPort === null ? {} : { PortBindings: { [`${MONGO_PORT}/tcp`]: [{ HostIp: LOOPBACK, HostPort: String(spec.hostPort) }] } }),
      Mounts: [{ Type: "volume", Source: dataVolumeOf(config.ownerPrefix, instance), Target: DATA_FOLDER }],
    },
  };
}

/** On the container and its volume. */
export function ownLabels(ownerPrefix: string, instance: SqlInstanceName): Record<string, string> {
  return { [labelKeyOf(ownerPrefix)]: labelValueOf(instance), [vaultLabelKeyOf(ownerPrefix)]: instance.vault };
}

function containerLabels(ownerPrefix: string, instance: SqlInstanceName, hostPort: number | null): Record<string, string> {
  const labels = ownLabels(ownerPrefix, instance);

  return hostPort === null ? labels : { ...labels, [hostPortLabelKeyOf(ownerPrefix)]: String(hostPort) };
}
