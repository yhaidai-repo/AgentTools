import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, it } from "node:test";
import type { SandboxRegistry } from "../docker/SandboxRegistry";
import { SandboxRoutes } from "../http/SandboxRoutes";
import type { SqlLocalRoutes } from "../sqllocal/SqlLocalRoutes";
import { MongoLocalRoutes } from "./MongoLocalRoutes";
import { mongoPasswordOf } from "./mongoSecrets";
import { CONTAINER, TOKEN, mongoLocalFixture, type MongoLocalFixture } from "./testing/mongoLocalFixture";

interface Answer {
  status: number;
  json: unknown;
}

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});

async function serve(fixture: MongoLocalFixture): Promise<(method: string, path: string, body?: unknown) => Promise<Answer>> {
  const registry = { list: () => [] } as unknown as SandboxRegistry;
  const routes = new SandboxRoutes(registry, {} as SqlLocalRoutes, new MongoLocalRoutes(fixture.service));
  const server = createServer((request, response) => void routes.handle(request, response));

  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return async (method, path, body) => {
    const response = await fetch(`${base}${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "Content-Type": "application/json" } });
    const text = await response.text();

    return { status: response.status, json: text ? JSON.parse(text) : null };
  };
}

const BASE = "/mongo-local/shop/main";

describe("the Local Mongo routes", () => {
  it("serves the whole life of an instance", async () => {
    const call = await serve(mongoLocalFixture());

    const provisioned = await call("POST", "/mongo-local", { vault: "shop", name: "main", hostPort: 27102 });
    const connection = await call("GET", BASE);
    const listed = await call("GET", "/mongo-local?vault=shop");
    const hosts = await call("GET", "/mongo-local/hosts");
    const stopped = await call("POST", `${BASE}/stop`);
    const started = await call("POST", `${BASE}/start`);
    const removed = await call("DELETE", `${BASE}?volume=true`);
    const gone = await call("GET", BASE);

    assert.equal(provisioned.status, 201);
    assert.equal((provisioned.json as { hostPort: number }).hostPort, 27102);
    assert.equal((connection.json as { password: string }).password, mongoPasswordOf(TOKEN, CONTAINER));
    assert.equal((listed.json as unknown[]).length, 1);
    assert.equal(JSON.stringify(listed.json).includes("password"), false);
    assert.deepEqual((hosts.json as { host: string }[]).map((entry) => entry.host), [CONTAINER]);
    assert.equal((stopped.json as { state: string }).state, "exited");
    assert.equal((started.json as { state: string }).state, "running");
    assert.equal(removed.status, 204);
    assert.equal(gone.status, 404);
  });

  it("answers 400 for an invalid name or port and 404 for a route that does not exist", async () => {
    const call = await serve(mongoLocalFixture());

    assert.equal((await call("POST", "/mongo-local", { vault: "Shop!", name: "main" })).status, 400);
    assert.equal((await call("POST", "/mongo-local", { vault: "shop" })).status, 400);
    assert.equal((await call("POST", "/mongo-local", { vault: "shop", name: "main", hostPort: 80 })).status, 400);
    assert.equal((await call("GET", "/mongo-local/shop/main/unknown")).status, 404);
    assert.equal((await call("GET", "/mongo-local?vault=BAD")).status, 400);
  });
});
