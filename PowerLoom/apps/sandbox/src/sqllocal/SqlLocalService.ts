import type { Readable } from "node:stream";
import type Docker from "dockerode";
import { RestoreQueue } from "../docker/RestoreQueue";
import { BackupFiles } from "./BackupFiles";
import type { BackupRequest } from "./models/BackupRequest";
import type { InstanceContext } from "./models/InstanceContext";
import type { LoadResult } from "./models/LoadResult";
import type { Readiness } from "./models/Readiness";
import type { RestoreRequest } from "./models/RestoreRequest";
import type { RestoreResult } from "./models/RestoreResult";
import type { SqlBackup } from "./models/SqlBackup";
import type { SqlConnection } from "./models/SqlConnection";
import type { SqlInstance } from "./models/SqlInstance";
import type { SqlHostAddress } from "./models/SqlHostAddress";
import type { SqlInstanceName } from "./models/SqlInstanceName";
import type { SqlLocalConfig } from "./models/SqlLocalConfig";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import type { SqlPortWish } from "./models/SqlPortWish";
import type { SqlPublication } from "./models/SqlPublication";
import { refuse, succeed } from "./outcomes";
import { SnapshotLoader } from "./SnapshotLoader";
import { SnapshotStage } from "./SnapshotStage";
import { SqlBackups } from "./SqlBackups";
import { SqlContainerShell } from "./SqlContainerShell";
import { SqlContainers } from "./SqlContainers";
import { SqlRestorer } from "./SqlRestorer";
import { SqlSession } from "./SqlSession";
import { SQL_PORT, SQL_USER, containerNameOf, labelValueOf } from "./sqlLocalNames";
import { sqlPasswordOf } from "./sqlPassword";

// A new container's first start creates its system databases: it takes longer than a restart.
const FIRST_START: Readiness = { attempts: 45, pauseMs: 2000 };
const RUNNING_INSTANCE: Readiness = { attempts: 15, pauseMs: 2000 };

// Local SQL Server instances in Docker, for the agents' local databases: provisioning, loading a snapshot, backups,
// restores and resets. One call at a time per instance, so a restore never meets a load or a backup of the same one.
export class SqlLocalService {
  private readonly containers: SqlContainers;
  private readonly shell: SqlContainerShell;
  private readonly queue = new RestoreQueue();

  constructor(
    docker: Docker,
    private readonly config: SqlLocalConfig,
    private readonly firstStart: Readiness = FIRST_START,
    private readonly runningInstance: Readiness = RUNNING_INSTANCE,
    ownHostname?: string,
  ) {
    this.containers = new SqlContainers(docker, config, ownHostname);
    this.shell = new SqlContainerShell(docker);
  }

  /**
   * `memoryMb`: the container's memory limit, read from Settings when the server is provisioned; the service's own when left out.
   * `port`: the loopback port to publish; the first free one of the configured range when none is named.
   */
  provision(instance: SqlInstanceName, memoryMb?: number, port: SqlPortWish = {}): Promise<SqlLocalOutcome<SqlConnection>> {
    return this.exclusive(instance, () => this.provisionNow(instance, memoryMb, port));
  }

  /** Gives an existing container a loopback port (see SqlContainers.publishPort), then waits for SQL Server. */
  publishPort(instance: SqlInstanceName, port: SqlPortWish = {}): Promise<SqlLocalOutcome<SqlPublication>> {
    return this.exclusive(instance, () => this.publishNow(instance, port));
  }

  /** The vault's instances, or every vault's when `vault` is empty. */
  list(vault: string): Promise<SqlInstance[]> {
    return this.containers.list(vault || null);
  }

  /** The hosts that may be trusted as a SQL Server PowerLoom started (see SqlContainers.runningHosts), every vault's. */
  provisionedHosts(): Promise<SqlHostAddress[]> {
    return this.containers.runningHosts();
  }

  async connection(instance: SqlInstanceName): Promise<SqlLocalOutcome<SqlConnection>> {
    const found = await this.containers.find(instance);

    return found.ok ? succeed(this.connectionOf(found.value, found.value.state)) : found;
  }

  load(instance: SqlInstanceName, database: string, tar: Readable): Promise<SqlLocalOutcome<LoadResult>> {
    return this.onRunning(instance, ({ session, backups }) => new SnapshotLoader(session, new SnapshotStage(this.shell, session.container), backups).load(database, tar));
  }

  createBackup(instance: SqlInstanceName, request: BackupRequest): Promise<SqlLocalOutcome<SqlBackup>> {
    return this.onRunning(instance, ({ backups }) => backups.create(request, "manual"));
  }

  listBackups(instance: SqlInstanceName): Promise<SqlLocalOutcome<SqlBackup[]>> {
    return this.onRunning(instance, async ({ backups }) => succeed(await backups.list()));
  }

  deleteBackup(instance: SqlInstanceName, id: string): Promise<SqlLocalOutcome<null>> {
    return this.onRunning(instance, ({ backups }) => backups.delete(id));
  }

  restore(instance: SqlInstanceName, request: RestoreRequest): Promise<SqlLocalOutcome<RestoreResult>> {
    return this.onRunning(instance, ({ session, backups, files }) => new SqlRestorer(session, backups, files).restore(request));
  }

  reset(instance: SqlInstanceName, database: string): Promise<SqlLocalOutcome<RestoreResult>> {
    return this.onRunning(instance, ({ session, backups, files }) => new SqlRestorer(session, backups, files).reset(database));
  }

  /** Removes the container; its two volumes only with `withVolumes`. */
  remove(instance: SqlInstanceName, withVolumes: boolean): Promise<SqlLocalOutcome<null>> {
    return this.exclusive(instance, () => this.containers.remove(instance, withVolumes));
  }

  private async provisionNow(instance: SqlInstanceName, memoryMb: number | undefined, port: SqlPortWish): Promise<SqlLocalOutcome<SqlConnection>> {
    const created = await this.containers.provision(instance, memoryMb, port);

    if (!created.ok) {
      return created;
    }

    const context = this.contextOf(created.value);
    const ready = await context.session.waitUntilReady(this.firstStart);

    await context.files.prepareFolder();

    return succeed(this.connectionOf(created.value, ready ? created.value.state : "starting"));
  }

  private async publishNow(instance: SqlInstanceName, port: SqlPortWish): Promise<SqlLocalOutcome<SqlPublication>> {
    const changed = await this.containers.publishPort(instance, port);

    if (!changed.ok) {
      return changed;
    }

    const { instance: now, recreated, previousHostPort } = changed.value;
    const ready = recreated && now.state === "running" ? await this.contextOf(now).session.waitUntilReady(this.firstStart) : true;

    return succeed({ ...now, state: ready ? now.state : "starting", recreated, previousHostPort });
  }

  private exclusive<T>(instance: SqlInstanceName, work: () => Promise<T>): Promise<T> {
    return this.queue.run(containerNameOf(this.config.ownerPrefix, instance), work);
  }

  // The instance must exist, be running and answer SQL: the containers restart with the host and SQL Server takes
  // a while to come up.
  private onRunning<T>(instance: SqlInstanceName, work: (context: InstanceContext) => Promise<SqlLocalOutcome<T>>): Promise<SqlLocalOutcome<T>> {
    return this.exclusive(instance, async () => {
      const found = await this.containers.find(instance);

      return found.ok ? this.whenReady(found.value, work) : found;
    });
  }

  private async whenReady<T>(instance: SqlInstance, work: (context: InstanceContext) => Promise<SqlLocalOutcome<T>>): Promise<SqlLocalOutcome<T>> {
    if (instance.state !== "running") {
      return refuse(422, `The container of ${labelValueOf(instance)} is ${instance.state}, not running`);
    }

    const context = this.contextOf(instance);
    const ready = await context.session.waitUntilReady(this.runningInstance);

    return ready ? work(context) : refuse(422, `SQL Server in ${instance.host} does not accept connections yet: try again in a minute`);
  }

  private contextOf(instance: SqlInstance): InstanceContext {
    const session = new SqlSession(this.shell, instance.host, sqlPasswordOf(this.config.token, instance.host));
    const files = new BackupFiles(this.shell, instance.host);

    return { instance, session, files, backups: new SqlBackups(session, files) };
  }

  // The only place the password leaves this module: the answers of provision and of the connection route.
  private connectionOf(instance: SqlInstance, state: string): SqlConnection {
    return { ...instance, state, port: SQL_PORT, user: SQL_USER, password: sqlPasswordOf(this.config.token, instance.host) };
  }
}
