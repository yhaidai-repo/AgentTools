import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, it } from "node:test";
import type { SandboxRegistry } from "../docker/SandboxRegistry";
import { SandboxRoutes } from "../http/SandboxRoutes";
import type { MongoLocalRoutes } from "../mongolocal/MongoLocalRoutes";
import { SqlLocalRoutes } from "./SqlLocalRoutes";
import { sqlPasswordOf } from "./sqlPassword";
import { CONTAINER, DATABASE, TOKEN, localSqlFixture, type LocalSqlFixture } from "./testing/localSqlFixture";

interface Answer {
  status: number;
  contentType: string | null;
  text: string;
  json: unknown;
}

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});

async function serve(fixture: LocalSqlFixture): Promise<(method: string, path: string, body?: unknown) => Promise<Answer>> {
  const registry = { list: () => [] } as unknown as SandboxRegistry;
  const routes = new SandboxRoutes(registry, new SqlLocalRoutes(fixture.service), {} as MongoLocalRoutes);
  const server = createServer((request, response) => void routes.handle(request, response));

  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return async (method, path, body) => {
    const response = await fetch(`${base}${path}`, { method, body: bodyOf(body), headers: headersOf(body) });
    const text = await response.text();

    return { status: response.status, contentType: response.headers.get("content-type"), text, json: text ? tryParse(text) : null };
  };
}

function bodyOf(body: unknown): string | Uint8Array<ArrayBuffer> | undefined {
  if (body === undefined || typeof body === "string") {
    return body;
  }

  return Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body);
}

function headersOf(body: unknown): Record<string, string> {
  return Buffer.isBuffer(body) ? { "Content-Type": "application/x-tar" } : { "Content-Type": "application/json" };
}

function tryParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const BASE = "/sql-local/shop/main";

describe("the Local SQL routes", () => {
  it("serves the whole life of an instance", async () => {
    const fixture = localSqlFixture();
    const call = await serve(fixture);

    const provisioned = await call("POST", "/sql-local", { vault: "shop", name: "main" });
    const loaded = await call("PUT", `${BASE}/load?database=${DATABASE}`, Buffer.from("tar bytes"));
    const backup = await call("POST", `${BASE}/backups`, { database: DATABASE, label: "mine" });
    const backups = await call("GET", `${BASE}/backups`);
    const restored = await call("POST", `${BASE}/restore`, { backup: "template", database: DATABASE, asDatabase: "Analysis" });
    const reset = await call("POST", `${BASE}/reset`, { database: DATABASE });
    const deletedBackup = await call("DELETE", `${BASE}/backups/${(backup.json as { id: string }).id}`);
    const removed = await call("DELETE", BASE);

    assert.deepEqual([provisioned.status, loaded.status, backup.status, backups.status, restored.status, reset.status, deletedBackup.status, removed.status], [201, 200, 201, 200, 200, 200, 204, 204]);
    assert.equal(deletedBackup.text, "");
    assert.equal(removed.text, "");
  });

  it("answers provision with the connection, 201", async () => {
    const call = await serve(localSqlFixture());

    const answer = await call("POST", "/sql-local", { vault: "shop", name: "main" });

    assert.equal(answer.status, 201);
    assert.equal(answer.contentType, "application/json");
    assert.deepEqual(Object.keys(answer.json as object).sort(), ["createdAt", "host", "hostPort", "name", "password", "port", "state", "user", "vault"]);
    assert.deepEqual({ ...(answer.json as object), createdAt: "x" }, { vault: "shop", name: "main", host: CONTAINER, port: 1433, user: "sa", password: sqlPasswordOf(TOKEN, CONTAINER), state: "running", createdAt: "x", hostPort: 14330 });
  });

  it("publishes the host port the request names, and refuses one that is not a whole number from 1024 to 65535", async () => {
    const fixture = localSqlFixture();
    const call = await serve(fixture);

    const named = await call("POST", "/sql-local", { vault: "shop", name: "main", hostPort: 15000 });
    const low = await call("POST", "/sql-local", { vault: "shop", name: "low", hostPort: 80 });
    const text = await call("POST", "/sql-local", { vault: "shop", name: "text", hostPort: "x" });

    assert.equal((named.json as { hostPort: number }).hostPort, 15000);
    assert.deepEqual([low.status, text.status], [400, 400]);
    assert.match((low.json as { error: string }).error, /"hostPort" must be a whole number from 1024 to 65535/);
    assert.equal(fixture.docker.containers.length, 1);
  });

  it("passes the port a connection remembers on, and refuses one that is not a port", async () => {
    const fixture = localSqlFixture();
    const call = await serve(fixture);

    const preferred = await call("POST", "/sql-local", { vault: "shop", name: "main", preferredHostPort: 15000 });
    const bad = await call("POST", "/sql-local", { vault: "shop", name: "bad", preferredHostPort: 22 });

    assert.equal((preferred.json as { hostPort: number }).hostPort, 15000);
    assert.equal(bad.status, 400);
    assert.match((bad.json as { error: string }).error, /"preferredHostPort" must be a whole number/);
  });

  it("answers 409 for a named host port that is in use", async () => {
    const fixture = localSqlFixture();
    const call = await serve(fixture);

    fixture.docker.foreignPorts.add(15000);

    const answer = await call("POST", "/sql-local", { vault: "shop", name: "main", hostPort: 15000 });

    assert.equal(answer.status, 409);
    assert.equal(fixture.docker.containers.length, 0);
  });

  it("publishes a port on an existing container: 200 with what was done and no password", async () => {
    const fixture = localSqlFixture();
    const call = await serve(fixture);

    await call("POST", "/sql-local", { vault: "shop", name: "main", hostPort: 15000 });

    const same = await call("POST", `${BASE}/port`, {});
    const moved = await call("POST", `${BASE}/port`, { hostPort: 15001 });

    assert.equal(same.status, 200);
    assert.deepEqual({ ...(same.json as object) }, { vault: "shop", name: "main", host: CONTAINER, state: "running", createdAt: (same.json as { createdAt: string }).createdAt, hostPort: 15000, recreated: false, previousHostPort: 15000 });
    assert.equal(moved.status, 200);
    assert.equal((moved.json as { recreated: boolean }).recreated, true);
    assert.equal((moved.json as { hostPort: number }).hostPort, 15001);
    assert.equal(moved.text.includes("password"), false);
  });

  it("answers 404 when publishing a port of an unknown instance, and 400 for a bad port or name", async () => {
    const call = await serve(localSqlFixture());

    const unknown = await call("POST", `${BASE}/port`, {});
    const badPort = await call("POST", `${BASE}/port`, { hostPort: 22 });
    const badName = await call("POST", "/sql-local/shop/Bad_Name/port", {});

    assert.deepEqual([unknown.status, badPort.status, badName.status], [404, 400, 400]);
  });

  it("starts the container with the memory limit the request names, else the service's own", async () => {
    const fixture = localSqlFixture();
    const call = await serve(fixture);

    await call("POST", "/sql-local", { vault: "shop", name: "main", memoryMb: 6144 });
    await call("POST", "/sql-local", { vault: "shop", name: "other" });

    assert.deepEqual(fixture.docker.containers.map((container) => container.options?.HostConfig?.Memory), [6144 * 1024 * 1024, 2048 * 1024 * 1024]);
  });

  it("refuses a memory limit that is not a whole number of MB in range, and starts nothing", async () => {
    const fixture = localSqlFixture();
    const call = await serve(fixture);

    const text = await call("POST", "/sql-local", { vault: "shop", name: "main", memoryMb: "lots" });
    const tiny = await call("POST", "/sql-local", { vault: "shop", name: "main", memoryMb: 12 });

    assert.deepEqual([text.status, tiny.status], [400, 400]);
    assert.match((text.json as { error: string }).error, /"memoryMb" must be a whole number/);
    assert.equal(fixture.docker.containers.length, 0);
  });

  it("lists without the password and answers the connection, with it, on the instance's own route", async () => {
    const call = await serve(localSqlFixture());

    await call("POST", "/sql-local", { vault: "shop", name: "main" });

    const list = await call("GET", "/sql-local?vault=shop");
    const all = await call("GET", "/sql-local");
    const one = await call("GET", BASE);

    assert.equal(list.status, 200);
    assert.equal((list.json as unknown[]).length, 1);
    assert.equal(list.text.includes("password"), false);
    assert.equal((all.json as unknown[]).length, 1);
    assert.equal((one.json as { password: string }).password, sqlPasswordOf(TOKEN, CONTAINER));
    assert.equal(((await call("GET", "/sql-local?vault=other")).json as unknown[]).length, 0);
  });

  it("streams the request body into the container as the snapshot's tar", async () => {
    const fixture = localSqlFixture();
    const call = await serve(fixture);

    await call("POST", "/sql-local", { vault: "shop", name: "main" });

    const answer = await call("PUT", `${BASE}/load?database=${DATABASE}`, Buffer.from("tar bytes"));
    const unpack = fixture.docker.execs.find((exec) => exec.argv[2]?.includes("tar -x"));

    assert.equal(unpack?.stdin, "tar bytes");
    assert.equal((answer.json as { templateBackupId: string }).templateBackupId, `template-${DATABASE}`);
    assert.deepEqual((answer.json as { tables: unknown[] }).tables.length, 2);
  });

  it("keeps the other routes of the service where they were", async () => {
    const call = await serve(localSqlFixture());

    const answer = await call("GET", "/sandboxes");

    assert.equal(answer.status, 200);
    assert.deepEqual(answer.json, []);
  });
});

describe("what the Local SQL routes refuse", () => {
  it("answers errors as {error} with the status of the failure", async () => {
    const fixture = localSqlFixture();
    const call = await serve(fixture);

    await call("POST", "/sql-local", { vault: "shop", name: "main" });

    const duplicate = await call("POST", "/sql-local", { vault: "shop", name: "main" });
    const unknown = await call("GET", "/sql-local/shop/nope");
    const invalid = await call("POST", "/sql-local", { vault: "Shop", name: "main" });

    assert.deepEqual([duplicate.status, unknown.status, invalid.status], [409, 404, 400]);
    [duplicate, unknown, invalid].forEach((answer) => {
      assert.equal(answer.contentType, "application/json");
      assert.deepEqual(Object.keys(answer.json as object), ["error"]);
    });
  });

  it("answers 400 for a body that is not JSON or lacks a field", async () => {
    const call = await serve(localSqlFixture());

    assert.equal((await call("POST", "/sql-local", "{not json")).status, 400);
    assert.equal((await call("POST", "/sql-local", { vault: "shop" })).status, 400);
    assert.equal((await call("POST", "/sql-local", { vault: 1, name: "main" })).status, 400);
    assert.deepEqual(Object.keys((await call("POST", "/sql-local", "[1]")).json as object), ["error"]);
  });

  it("answers 400 for an invalid vault or instance name in the path, before touching Docker", async () => {
    const fixture = localSqlFixture();
    const call = await serve(fixture);

    const statuses = [
      (await call("GET", "/sql-local/Shop/main")).status,
      (await call("DELETE", "/sql-local/shop/..%2Fmain")).status,
      (await call("GET", "/sql-local?vault=Bad_Vault")).status,
    ];

    assert.deepEqual(statuses, [400, 400, 400]);
    assert.equal(fixture.docker.execs.length, 0);
    assert.equal(fixture.docker.removedContainers.length, 0);
  });

  it("answers 400 for a load without a database or with an invalid one, and for backups without one", async () => {
    const fixture = localSqlFixture();
    const call = await serve(fixture);

    await call("POST", "/sql-local", { vault: "shop", name: "main" });

    assert.equal((await call("PUT", `${BASE}/load`, Buffer.from("t"))).status, 400);
    assert.equal((await call("PUT", `${BASE}/load?database=master`, Buffer.from("t"))).status, 400);
    assert.equal((await call("POST", `${BASE}/backups`, {})).status, 400);
    assert.equal((await call("POST", `${BASE}/backups`, { database: DATABASE, label: "x".repeat(101) })).status, 400);
    assert.equal((await call("POST", `${BASE}/restore`, { database: DATABASE })).status, 400);
    assert.equal((await call("POST", `${BASE}/reset`, {})).status, 400);
  });

  it("answers 409 for deleting the template and 404 for a backup that isn't there", async () => {
    const call = await serve(localSqlFixture());

    await call("POST", "/sql-local", { vault: "shop", name: "main" });
    await call("PUT", `${BASE}/load?database=${DATABASE}`, Buffer.from("t"));

    assert.equal((await call("DELETE", `${BASE}/backups/template-${DATABASE}`)).status, 409);
    assert.equal((await call("DELETE", `${BASE}/backups/20200101T000000-ffffffff`)).status, 404);
    assert.equal((await call("DELETE", `${BASE}/backups/..%2F..%2Fetc`)).status, 400);
  });

  it("answers 404 for a route that doesn't exist", async () => {
    const call = await serve(localSqlFixture());

    const statuses = [
      (await call("PATCH", "/sql-local")).status,
      (await call("GET", "/sql-local/shop")).status,
      (await call("GET", `${BASE}/unknown`)).status,
      (await call("PUT", `${BASE}/backups`)).status,
      (await call("GET", `${BASE}/backups/x/y`)).status,
    ];

    assert.deepEqual(statuses, [404, 404, 404, 404, 404]);
  });

  it("answers 422 for work that can't be done and 404 for an instance that isn't there", async () => {
    const fixture = localSqlFixture();
    const call = await serve(fixture);

    assert.equal((await call("POST", `${BASE}/reset`, { database: DATABASE })).status, 404);

    await call("POST", "/sql-local", { vault: "shop", name: "main" });
    fixture.docker.containers[0].state = "exited";

    assert.equal((await call("GET", `${BASE}/backups`)).status, 422);
  });

  it("removes the volumes only when volumes=true", async () => {
    const fixture = localSqlFixture();
    const call = await serve(fixture);

    await call("POST", "/sql-local", { vault: "shop", name: "main" });
    await call("DELETE", `${BASE}?volumes=false`);

    assert.equal(fixture.docker.volumes.size, 2);

    await call("POST", "/sql-local", { vault: "shop", name: "main" });
    await call("DELETE", `${BASE}?volumes=true`);

    assert.equal(fixture.docker.volumes.size, 0);
  });
});
