import { Readable } from "node:stream";
import type { SqlInstanceName } from "../models/SqlInstanceName";
import type { SqlLocalConfig } from "../models/SqlLocalConfig";
import { SqlLocalService } from "../SqlLocalService";
import { FakeDocker } from "./FakeDocker";
import { FakeSqlServer } from "./FakeSqlServer";

export const TOKEN = "test-service-token";
export const INSTANCE: SqlInstanceName = { vault: "shop", name: "main" };
export const CONTAINER = "powerloom-sql-shop-main";
export const DATABASE = "Shop";

/** A snapshot folder of two tables: a schema script, one data script per table, a post-data script, and the counts file. */
export const SNAPSHOT_FOLDER: Record<string, string> = {
  "01-schema-pre.sql": "TABLE m.User\nTABLE m.Role",
  "02-data/002-m.Role.sql": "ROWS m.Role 1",
  "02-data/001-m.User.sql": "ROWS m.User 2",
  "03-schema-post.sql": "INDEX ix_user",
  "snapshot.json": JSON.stringify({ tables: [{ table: "m.User", rows: 2, file: "02-data/001-m.User.sql" }, { table: "m.Role", rows: 1, file: "02-data/002-m.Role.sql" }] }),
};

export interface LocalSqlFixture {
  docker: FakeDocker;
  sql: FakeSqlServer;
  service: SqlLocalService;
  config: SqlLocalConfig;
}

export function localSqlFixture(overrides: Partial<SqlLocalConfig> = {}): LocalSqlFixture {
  const docker = new FakeDocker();
  const sql = new FakeSqlServer();
  const config: SqlLocalConfig = { token: TOKEN, image: "mssql-image:test", network: null, memoryMb: 2048, ownerPrefix: "", hostPortFirst: 14330, hostPortLast: 14333, ...overrides };
  const service = new SqlLocalService(docker.asDocker(), config, { attempts: 2, pauseMs: 0 }, { attempts: 2, pauseMs: 0 }, docker.ownHostname);

  docker.responder = sql.respond;
  sql.snapshotFolder = { ...SNAPSHOT_FOLDER };

  return { docker, sql, service, config };
}

/** A fixture whose instance is provisioned and running. */
export async function provisionedFixture(): Promise<LocalSqlFixture> {
  const fixture = localSqlFixture();

  await fixture.service.provision(INSTANCE);

  return fixture;
}

export function tarBody(): Readable {
  return Readable.from([Buffer.from("tar bytes")]);
}
