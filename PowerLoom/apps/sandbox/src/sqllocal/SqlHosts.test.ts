import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, it } from "node:test";
import type { SandboxRegistry } from "../docker/SandboxRegistry";
import { SandboxRoutes } from "../http/SandboxRoutes";
import type { MongoLocalRoutes } from "../mongolocal/MongoLocalRoutes";
import { SqlLocalRoutes } from "./SqlLocalRoutes";
import { SQL_LOCAL_LABEL, SQL_LOCAL_VAULT_LABEL } from "./sqlLocalNames";
import { CONTAINER, INSTANCE, localSqlFixture, provisionedFixture } from "./testing/localSqlFixture";

const LABELS = { [SQL_LOCAL_LABEL]: "shop/main", [SQL_LOCAL_VAULT_LABEL]: "shop" };

describe("the hosts that may be trusted as SQL Servers PowerLoom started", () => {
  it("lists a running container under its derived name with its address on the instances' network", async () => {
    const { docker, service } = await provisionedFixture();

    docker.containers[0].ip = "172.18.0.7";

    assert.deepEqual(await service.provisionedHosts(), [{ host: CONTAINER, address: "172.18.0.7" }]);
  });

  it("leaves out a stopped container, though the instance list still shows it", async () => {
    const { docker, service } = await provisionedFixture();

    docker.containers[0].state = "exited";

    assert.deepEqual(await service.provisionedHosts(), []);
    assert.deepEqual((await service.list("shop")).map((instance) => instance.state), ["exited"]);
  });

  it("leaves out a container whose label names an instance but whose real name is another", async () => {
    const { docker, service } = localSqlFixture();

    docker.add("powerloom-sql-shop-impostor", LABELS);

    assert.deepEqual(await service.provisionedHosts(), []);
    assert.equal((await service.list("shop")).length, 1);
  });

  it("leaves out a container that has no address on the network", async () => {
    const { docker, service } = await provisionedFixture();

    docker.containers[0].ip = null;

    assert.deepEqual(await service.provisionedHosts(), []);
  });

  it("takes the address on the network the instances join, not on another", async () => {
    const { docker, service } = localSqlFixture({ network: "custom-net" });

    docker.add(CONTAINER, LABELS).ip = "172.18.0.9";

    assert.deepEqual(await service.provisionedHosts(), []);

    const created = localSqlFixture({ network: "custom-net" });

    await created.service.provision(INSTANCE);

    assert.equal((await created.service.provisionedHosts()).length, 1);
  });

  it("sees only its own stack's containers", async () => {
    const { docker, service } = localSqlFixture({ ownerPrefix: "flowdev-" });

    docker.add(CONTAINER, LABELS);

    assert.deepEqual(await service.provisionedHosts(), []);
  });

  it("lists none when the network can't be told, rather than a host without one", async () => {
    const { docker, service } = await provisionedFixture();

    docker.ownNetworks = [];

    assert.deepEqual(await service.provisionedHosts(), []);
  });
});

describe("GET /sql-local/hosts", () => {
  const servers: Server[] = [];

  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  });

  it("answers the trusted hosts, without the stopped ones and without a password", async () => {
    const { docker, service } = await provisionedFixture();
    const other = await service.provision({ vault: "shop", name: "other" });
    const routes = new SandboxRoutes({ list: () => [] } as unknown as SandboxRegistry, new SqlLocalRoutes(service), {} as MongoLocalRoutes);
    const server = createServer((request, response) => void routes.handle(request, response));

    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    docker.containers[1].state = "exited";

    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/sql-local/hosts`);
    const body = await response.json();

    assert.equal(other.ok, true);
    assert.equal(response.status, 200);
    assert.deepEqual(body, [{ host: CONTAINER, address: "172.18.0.2" }]);
  });
});
