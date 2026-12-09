import type Docker from "dockerode";
import { labelValueOf } from "../sqllocal/sqlLocalNames";
import { RestoreQueue } from "../docker/RestoreQueue";
import type { Readiness } from "../sqllocal/models/Readiness";
import type { SqlHostAddress } from "../sqllocal/models/SqlHostAddress";
import type { SqlInstanceName } from "../sqllocal/models/SqlInstanceName";
import type { SqlLocalOutcome } from "../sqllocal/models/SqlLocalOutcome";
import type { SqlPortWish } from "../sqllocal/models/SqlPortWish";
import { refuse, succeed } from "../sqllocal/outcomes";
import { SqlContainerShell } from "../sqllocal/SqlContainerShell";
import type { MongoConnection } from "./models/MongoConnection";
import type { MongoInstance } from "./models/MongoInstance";
import type { MongoLocalConfig } from "./models/MongoLocalConfig";
import { MongoContainers } from "./MongoContainers";
import { MONGO_PORT, MONGO_USER, REPLICA_SET } from "./mongoLocalNames";
import { mongoPasswordOf } from "./mongoSecrets";
import { MongoSession } from "./MongoSession";

// A new container's first start creates its data files and the root user: it takes longer than a restart.
const FIRST_START: Readiness = { attempts: 45, pauseMs: 2000 };
const RUNNING_INSTANCE: Readiness = { attempts: 15, pauseMs: 2000 };

// Local Mongo servers in Docker, for the agents' local databases: each runs as a one-node replica set so that multi-document
// transactions work. One call at a time per instance, so a start never meets a removal of the same one.
export class MongoLocalService {
  private readonly containers: MongoContainers;
  private readonly shell: SqlContainerShell;
  private readonly queue = new RestoreQueue();

  constructor(
    docker: Docker,
    private readonly config: MongoLocalConfig,
    private readonly firstStart: Readiness = FIRST_START,
    private readonly runningInstance: Readiness = RUNNING_INSTANCE,
    ownHostname?: string,
  ) {
    this.containers = new MongoContainers(docker, config, ownHostname);
    this.shell = new SqlContainerShell(docker);
  }

  /**
   * `memoryMb`: the container's memory limit; the service's own when left out.
   * `port`: the loopback port to publish; the first free one of the configured range when none is named.
   */
  provision(instance: SqlInstanceName, memoryMb?: number, port: SqlPortWish = {}): Promise<SqlLocalOutcome<MongoConnection>> {
    return this.exclusive(instance, () => this.provisionNow(instance, memoryMb, port));
  }

  /** The vault's instances, or every vault's when `vault` is empty. */
  list(vault: string): Promise<MongoInstance[]> {
    return this.containers.list(vault || null);
  }

  /** The hosts that may be trusted as a Mongo PowerLoom started (see MongoContainers.runningHosts), every vault's. */
  provisionedHosts(): Promise<SqlHostAddress[]> {
    return this.containers.runningHosts();
  }

  async connection(instance: SqlInstanceName): Promise<SqlLocalOutcome<MongoConnection>> {
    const found = await this.containers.find(instance);

    return found.ok ? succeed(this.connectionOf(found.value, found.value.state)) : found;
  }

  /** Starts a stopped server (and waits for it to be primary again) or stops a running one. */
  setRunning(instance: SqlInstanceName, running: boolean): Promise<SqlLocalOutcome<MongoConnection>> {
    return this.exclusive(instance, () => this.setRunningNow(instance, running));
  }

  /** Removes the container; its volume only with `withVolume`. */
  remove(instance: SqlInstanceName, withVolume: boolean): Promise<SqlLocalOutcome<null>> {
    return this.exclusive(instance, () => this.containers.remove(instance, withVolume));
  }

  private async provisionNow(instance: SqlInstanceName, memoryMb: number | undefined, port: SqlPortWish): Promise<SqlLocalOutcome<MongoConnection>> {
    const created = await this.containers.provision(instance, memoryMb, port);

    return created.ok ? this.readyOrDiscarded(instance, await this.afterStart(created.value, this.firstStart)) : created;
  }

  // A first provision that doesn't end ready leaves no container behind (its volume stays), so the same call can be repeated
  // instead of answering "exists" to the retry.
  private async readyOrDiscarded(instance: SqlInstanceName, started: SqlLocalOutcome<MongoConnection>): Promise<SqlLocalOutcome<MongoConnection>> {
    if (!started.ok) {
      await this.containers.remove(instance, false);
    }

    return started;
  }

  private async setRunningNow(instance: SqlInstanceName, running: boolean): Promise<SqlLocalOutcome<MongoConnection>> {
    const changed = await this.containers.setRunning(instance, running);

    if (!changed.ok) {
      return changed;
    }

    return running ? this.afterStart(changed.value, this.runningInstance) : succeed(this.connectionOf(changed.value, changed.value.state));
  }

  // Waits for Mongo, then makes sure it is the replica set: on a first start that creates it, on a restart it finds it.
  private async afterStart(instance: MongoInstance, readiness: Readiness): Promise<SqlLocalOutcome<MongoConnection>> {
    const session = this.sessionOf(instance);

    if (!(await session.waitUntilReady(readiness))) {
      return refuse(422, `Mongo in ${instance.host} is still starting and does not accept sign-ins yet: try again in a minute`);
    }

    const replicated = await session.ensureReplicaSet(readiness);

    return replicated.ok ? succeed(this.connectionOf(instance, instance.state)) : refuse(422, `Mongo in ${instance.host} runs but is not a replica set yet (${replicated.reason}): start it again, or remove it and provision it`);
  }

  private exclusive<T>(instance: SqlInstanceName, work: () => Promise<T>): Promise<T> {
    return this.queue.run(labelValueOf(instance), work);
  }

  private sessionOf(instance: MongoInstance): MongoSession {
    return new MongoSession(this.shell, instance.host, mongoPasswordOf(this.config.token, instance.host));
  }

  // The only place the password leaves this module: the answers of provision, start and the connection route.
  private connectionOf(instance: MongoInstance, state: string): MongoConnection {
    return { ...instance, state, port: MONGO_PORT, user: MONGO_USER, password: mongoPasswordOf(this.config.token, instance.host), replicaSet: REPLICA_SET };
  }
}
