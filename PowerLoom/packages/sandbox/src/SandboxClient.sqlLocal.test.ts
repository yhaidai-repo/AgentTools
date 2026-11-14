import assert from "node:assert/strict";
import { test } from "node:test";
import type { Dispatcher } from "undici";
import { SandboxClient } from "./SandboxClient";

interface Call {
  url: string;
  method: string;
  authorization: string | undefined;
  contentType: string | undefined;
  body: unknown;
}

interface Fixture {
  client: SandboxClient;
  calls: Call[];
  timeouts: number[];
}

function fixture(status: number, body: unknown): Fixture {
  const calls: Call[] = [];
  const timeouts: number[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;

    calls.push({ url, method: init.method!, authorization: headers.Authorization, contentType: headers["Content-Type"], body: init.body });

    return new Response(body === null ? null : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  const dispatcherFor = (timeoutMs: number): Dispatcher => {
    timeouts.push(timeoutMs);

    return { destroy: async () => {} } as unknown as Dispatcher;
  };

  return { client: new SandboxClient("http://sandbox:3300", "secret-token", fetcher, dispatcherFor), calls, timeouts };
}

const connection = { vault: "work", name: "dev", host: "powerloom-sql-work-dev", port: 1433, user: "sa", password: "p", state: "running" };

test("provisionSql posts the vault and name to /sql-local with the bearer token", async () => {
  const { client, calls } = fixture(201, connection);

  const answer = await client.provisionSql("work", "dev");

  assert.deepEqual(answer, { ok: true, value: connection });
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].url, "http://sandbox:3300/sql-local");
  assert.equal(calls[0].authorization, "Bearer secret-token");
  assert.equal(calls[0].contentType, "application/json");
  assert.deepEqual(JSON.parse(calls[0].body as string), { vault: "work", name: "dev" });
});

test("provisionSql carries the memory limit Settings has, when given", async () => {
  const { client, calls } = fixture(201, connection);

  await client.provisionSql("work", "dev", 6144);

  assert.deepEqual(JSON.parse(calls[0].body as string), { vault: "work", name: "dev", memoryMb: 6144 });
});

test("provisionSql waits long enough for the image to be pulled", async () => {
  const { client, timeouts } = fixture(201, connection);

  await client.provisionSql("work", "dev");

  assert.deepEqual(timeouts, [10 * 60_000]);
});

test("listSql asks for the vault's instances", async () => {
  const { client, calls } = fixture(200, []);

  await client.listSql("my vault");

  assert.equal(calls[0].method, "GET");
  assert.equal(calls[0].url, "http://sandbox:3300/sql-local?vault=my%20vault");
});

test("sqlConnection gets one instance by its vault and name", async () => {
  const { client, calls } = fixture(200, connection);

  await client.sqlConnection("work", "dev");

  assert.equal(calls[0].method, "GET");
  assert.equal(calls[0].url, "http://sandbox:3300/sql-local/work/dev");
});

test("loadSql puts the tar as application/x-tar with the database in the query and the long load timeout", async () => {
  const { client, calls, timeouts } = fixture(200, { database: "Shop", tables: [], mismatches: [], errors: [], warnings: [], templateBackupId: "b1" });
  const tar = new Uint8Array([1, 2, 3]);

  const answer = await client.loadSql("work", "dev", "Shop Copy", tar);

  assert.equal(answer.ok, true);
  assert.equal(calls[0].method, "PUT");
  assert.equal(calls[0].url, "http://sandbox:3300/sql-local/work/dev/load?database=Shop%20Copy");
  assert.equal(calls[0].contentType, "application/x-tar");
  assert.equal(calls[0].body, tar);
  assert.deepEqual(timeouts, [30 * 60_000]);
});

test("createSqlBackup posts the database and label", async () => {
  const { client, calls } = fixture(201, { id: "b2" });

  await client.createSqlBackup("work", "dev", { database: "Shop", label: "before cleanup" });

  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].url, "http://sandbox:3300/sql-local/work/dev/backups");
  assert.deepEqual(JSON.parse(calls[0].body as string), { database: "Shop", label: "before cleanup" });
});

test("listSqlBackups and deleteSqlBackup use the backups route", async () => {
  const list = fixture(200, []);
  const remove = fixture(204, null);

  await list.client.listSqlBackups("work", "dev");
  const removed = await remove.client.deleteSqlBackup("work", "dev", "b 2");

  assert.equal(list.calls[0].url, "http://sandbox:3300/sql-local/work/dev/backups");
  assert.equal(remove.calls[0].method, "DELETE");
  assert.equal(remove.calls[0].url, "http://sandbox:3300/sql-local/work/dev/backups/b%202");
  assert.deepEqual(removed, { ok: true, value: null });
});

test("restoreSql posts the backup, database and the new name", async () => {
  const { client, calls } = fixture(200, { restoredAs: "Shop_check", autoBackupId: null, discarded: [] });

  await client.restoreSql("work", "dev", { backup: "template", database: "Shop", asDatabase: "Shop_check" });

  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].url, "http://sandbox:3300/sql-local/work/dev/restore");
  assert.deepEqual(JSON.parse(calls[0].body as string), { backup: "template", database: "Shop", asDatabase: "Shop_check" });
});

test("resetSql posts the database to the reset route", async () => {
  const { client, calls } = fixture(200, { restoredAs: "Shop", autoBackupId: "a1", discarded: [] });

  await client.resetSql("work", "dev", "Shop");

  assert.equal(calls[0].url, "http://sandbox:3300/sql-local/work/dev/reset");
  assert.deepEqual(JSON.parse(calls[0].body as string), { database: "Shop" });
});

test("removeSql keeps the volumes unless asked, and answers null for the empty 204", async () => {
  const keep = fixture(204, null);
  const drop = fixture(204, null);

  const kept = await keep.client.removeSql("work", "dev", false);
  await drop.client.removeSql("work", "dev", true);

  assert.equal(keep.calls[0].method, "DELETE");
  assert.equal(keep.calls[0].url, "http://sandbox:3300/sql-local/work/dev?volumes=false");
  assert.equal(drop.calls[0].url, "http://sandbox:3300/sql-local/work/dev?volumes=true");
  assert.deepEqual(kept, { ok: true, value: null });
});

test("an {error} answer of the Local SQL routes is the failure's message", async () => {
  const { client } = fixture(409, { error: "dev already exists" });

  const answer = await client.provisionSql("work", "dev");

  assert.deepEqual(answer, { ok: false, message: "dev already exists", failure: "failed" });
});

test("a 422 is a refusal and a 401 a denied token", async () => {
  const refused = await fixture(422, { error: "the schema script failed" }).client.resetSql("work", "dev", "Shop");
  const denied = await fixture(401, { error: "token" }).client.listSql("work");

  assert.equal(refused.ok === false && refused.failure, "refused");
  assert.equal(denied.ok === false && denied.failure, "denied");
});

test("provisionSql carries the host port, when given", async () => {
  const { client, calls } = fixture(201, connection);

  await client.provisionSql("work", "dev", 6144, { hostPort: 15000, preferredHostPort: 14330 });

  assert.deepEqual(JSON.parse(calls[0].body as string), { vault: "work", name: "dev", memoryMb: 6144, hostPort: 15000, preferredHostPort: 14330 });
});

test("sqlHosts reads the trusted hosts from /sql-local/hosts with the bearer token", async () => {
  const hosts = [{ host: "powerloom-sql-work-dev", address: "172.18.0.5" }];
  const { client, calls } = fixture(200, hosts);

  const answer = await client.sqlHosts();

  assert.deepEqual(answer, { ok: true, value: hosts });
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[0].url, "http://sandbox:3300/sql-local/hosts");
  assert.equal(calls[0].authorization, "Bearer secret-token");
});

test("publishSqlPort posts the port to the instance's /port route and waits as long as a restore", async () => {
  const published = { vault: "work", name: "dev", host: "powerloom-sql-work-dev", state: "running", hostPort: 15000, recreated: true, previousHostPort: null };
  const { client, calls, timeouts } = fixture(200, published);

  const answer = await client.publishSqlPort("work", "dev", { hostPort: 15000 });

  assert.deepEqual(answer, { ok: true, value: published });
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].url, "http://sandbox:3300/sql-local/work/dev/port");
  assert.deepEqual(JSON.parse(calls[0].body as string), { hostPort: 15000 });
  assert.deepEqual(timeouts, [10 * 60_000]);
});

test("publishSqlPort sends an empty body when no port is named", async () => {
  const { client, calls } = fixture(200, null);

  await client.publishSqlPort("work", "dev");

  assert.deepEqual(JSON.parse(calls[0].body as string), {});
});
