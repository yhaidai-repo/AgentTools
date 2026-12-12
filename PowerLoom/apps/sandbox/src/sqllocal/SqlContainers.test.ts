import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { SQL_LOCAL_LABEL, SQL_LOCAL_VAULT_LABEL } from "./sqlLocalNames";
import { sqlPasswordOf } from "./sqlPassword";
import { CONTAINER, INSTANCE, TOKEN, localSqlFixture, provisionedFixture } from "./testing/localSqlFixture";

function failureOf(outcome: SqlLocalOutcome<unknown>): { status: number; reason: string } {
  assert.equal(outcome.ok, false);

  return outcome as unknown as { status: number; reason: string };
}

describe("provisioning", () => {
  it("creates the two labelled volumes and a container on the service's network, publishing a loopback port", async () => {
    const { docker, service } = localSqlFixture();

    const outcome = await service.provision(INSTANCE);
    const container = docker.containers[0];

    assert.equal(outcome.ok, true);
    assert.deepEqual([...docker.volumes.keys()].sort(), ["powerloom-sql-backup-shop-main", "powerloom-sql-data-shop-main"]);
    assert.equal(docker.volumes.get("powerloom-sql-data-shop-main")?.[SQL_LOCAL_LABEL], "shop/main");
    assert.equal(container.name, CONTAINER);
    assert.equal(container.options?.Image, "mssql-image:test");
    assert.equal(container.options?.Labels?.[SQL_LOCAL_LABEL], "shop/main");
    assert.equal(container.options?.HostConfig?.NetworkMode, "compose_default");
    assert.deepEqual(container.options?.HostConfig?.RestartPolicy, { Name: "unless-stopped" });
    assert.equal(container.options?.HostConfig?.Memory, 2048 * 1024 * 1024);
    assert.deepEqual(container.options?.HostConfig?.PortBindings, { "1433/tcp": [{ HostIp: "127.0.0.1", HostPort: "14330" }] });
    assert.deepEqual(container.options?.HostConfig?.Mounts?.map((mount) => [mount.Source, mount.Target]), [["powerloom-sql-data-shop-main", "/var/opt/mssql"], ["powerloom-sql-backup-shop-main", "/var/opt/mssql/backup"]]);
  });

  it("answers with the connection: the container's name as host, port 1433, sa and the derived password", async () => {
    const { service } = localSqlFixture();

    const outcome = await service.provision(INSTANCE);

    assert.equal(outcome.ok && outcome.value.host, CONTAINER);
    assert.equal(outcome.ok && outcome.value.port, 1433);
    assert.equal(outcome.ok && outcome.value.user, "sa");
    assert.equal(outcome.ok && outcome.value.password, sqlPasswordOf(TOKEN, CONTAINER));
    assert.equal(outcome.ok && outcome.value.state, "running");
  });

  it("hands the same password to SQL Server and to the answer, and keeps it out of the labels", async () => {
    const { docker, service } = localSqlFixture();

    const outcome = await service.provision(INSTANCE);
    const password = outcome.ok ? outcome.value.password : "";

    assert.ok(docker.containers[0].options?.Env?.includes(`MSSQL_SA_PASSWORD=${password}`));
    assert.equal(JSON.stringify(docker.containers[0].options?.Labels).includes(password), false);
  });

  it("pulls the image only when the service doesn't have it", async () => {
    const { docker, service } = localSqlFixture();

    await service.provision(INSTANCE);
    assert.deepEqual(docker.pulled, ["mssql-image:test"]);

    const second = localSqlFixture();

    second.docker.images.add("mssql-image:test");
    await second.service.provision(INSTANCE);
    assert.deepEqual(second.docker.pulled, []);
  });

  it("prepares the backup folder as root and waits for SQL Server", async () => {
    const { sql, service } = localSqlFixture();

    await service.provision(INSTANCE);

    assert.deepEqual(sql.chownRuns, [{ user: "root", folder: "/var/opt/mssql/backup" }]);
    assert.ok(sql.statements.includes("SELECT 1"));
  });

  it("answers starting when SQL Server doesn't accept connections within the wait", async () => {
    const { sql, service } = localSqlFixture();

    sql.ready = false;

    const outcome = await service.provision(INSTANCE);

    assert.equal(outcome.ok && outcome.value.state, "starting");
  });

  it("uses the configured network without asking Docker for the service's own", async () => {
    const { docker, service } = localSqlFixture({ network: "custom-net" });

    docker.ownHostname = "not-a-container";
    await service.provision(INSTANCE);

    assert.equal(docker.containers[0].options?.HostConfig?.NetworkMode, "custom-net");
  });

  it("refuses with 422 when no network is configured and the service's own can't be read", async () => {
    const { docker, service } = localSqlFixture();

    docker.ownNetworks = [];

    const failure = failureOf(await service.provision(INSTANCE));

    assert.equal(failure.status, 422);
    assert.match(failure.reason, /SQL_LOCAL_NETWORK/);
    assert.equal(docker.containers.length, 0);
  });

  it("removes a container that was created but won't start, so a retry isn't refused as existing", async () => {
    const { docker, service } = localSqlFixture();

    docker.failStart = true;

    await assert.rejects(() => service.provision(INSTANCE), /start failed/);
    assert.deepEqual(docker.removedContainers, [CONTAINER]);
    assert.equal(docker.volumes.size, 2);

    docker.failStart = false;

    assert.equal((await service.provision(INSTANCE)).ok, true);
  });

  it("refuses a second provision of the same instance with 409", async () => {
    const { docker, service } = await provisionedFixture();

    const failure = failureOf(await service.provision(INSTANCE));

    assert.equal(failure.status, 409);
    assert.equal(docker.containers.length, 1);
  });

  it("refuses with 409 when a container without the label already has the name, and leaves it alone", async () => {
    const { docker, service } = localSqlFixture();

    docker.add(CONTAINER, {});

    const failure = failureOf(await service.provision(INSTANCE));

    assert.equal(failure.status, 409);
    assert.deepEqual(docker.removedContainers, []);
    assert.deepEqual(docker.containers[0].labels, {});
  });
});

describe("listing and finding", () => {
  it("lists only the containers that carry the label, with their vault and state and no password", async () => {
    const { docker, service } = await provisionedFixture();

    docker.add("powerloom-sql-shop-stranger", {});
    docker.add("web", { "other.label": "x" });

    const instances = await service.list("");

    assert.deepEqual(instances.map((instance) => [instance.vault, instance.name, instance.host, instance.state]), [["shop", "main", CONTAINER, "running"]]);
    assert.equal(JSON.stringify(instances).includes("password"), false);
    assert.match(instances[0].createdAt, /^\d{4}-\d\d-\d\dT/);
  });

  it("filters by vault", async () => {
    const { service } = await provisionedFixture();

    await service.provision({ vault: "other", name: "main" });

    assert.equal((await service.list("shop")).length, 1);
    assert.equal((await service.list("other")).length, 1);
    assert.equal((await service.list("")).length, 2);
    assert.equal((await service.list("nobody")).length, 0);
  });

  it("answers the connection of a known instance and 404 for an unknown one", async () => {
    const { service } = await provisionedFixture();

    const known = await service.connection(INSTANCE);
    const unknown = failureOf(await service.connection({ vault: "shop", name: "nope" }));

    assert.equal(known.ok && known.value.password, sqlPasswordOf(TOKEN, CONTAINER));
    assert.equal(unknown.status, 404);
  });

  it("doesn't see a container that carries the label of another instance", async () => {
    const { docker, service } = localSqlFixture();

    docker.add(CONTAINER, { [SQL_LOCAL_LABEL]: "shop-main/x" });

    assert.equal(failureOf(await service.connection(INSTANCE)).status, 404);
  });
});

describe("an owner prefix", () => {
  const PREFIXED = "flowdev-powerloom-sql-shop-main";

  it("prefixes the container, the volumes, the label keys and the host, and keeps the password input", async () => {
    const { docker, service } = localSqlFixture({ ownerPrefix: "flowdev-" });

    const outcome = await service.provision(INSTANCE);
    const container = docker.containers[0];

    assert.deepEqual([...docker.volumes.keys()].sort(), ["flowdev-powerloom-sql-backup-shop-main", "flowdev-powerloom-sql-data-shop-main"]);
    assert.equal(docker.volumes.get("flowdev-powerloom-sql-data-shop-main")?.["flowdev-powerloom.sql-local"], "shop/main");
    assert.equal(container.name, PREFIXED);
    assert.deepEqual(container.labels, { "flowdev-powerloom.sql-local": "shop/main", "flowdev-powerloom.sql-local.vault": "shop", "flowdev-powerloom.sql-local.host-port": "14330" });
    assert.deepEqual(container.options?.HostConfig?.Mounts?.map((mount) => mount.Source), ["flowdev-powerloom-sql-data-shop-main", "flowdev-powerloom-sql-backup-shop-main"]);
    assert.equal(outcome.ok && outcome.value.host, PREFIXED);
    assert.equal(outcome.ok && outcome.value.password, sqlPasswordOf(TOKEN, PREFIXED));
  });

  it("lists and finds only the instances that carry its own label key", async () => {
    const { docker, service } = localSqlFixture({ ownerPrefix: "flowdev-" });

    docker.add(CONTAINER, { [SQL_LOCAL_LABEL]: "shop/main", [SQL_LOCAL_VAULT_LABEL]: "shop" });

    assert.deepEqual(await service.list(""), []);
    assert.deepEqual(await service.list("shop"), []);
    assert.equal(failureOf(await service.connection(INSTANCE)).status, 404);
  });

  it("is not seen by an unprefixed stack either", async () => {
    const { docker, service } = localSqlFixture();

    docker.add(PREFIXED, { "flowdev-powerloom.sql-local": "shop/main", "flowdev-powerloom.sql-local.vault": "shop" });

    assert.deepEqual(await service.list(""), []);
    assert.equal(failureOf(await service.connection(INSTANCE)).status, 404);
  });

  it("never removes the volumes of the other stack's instance", async () => {
    const { docker, service } = await provisionedFixture();
    const dev = localSqlFixture({ ownerPrefix: "flowdev-" });

    docker.volumes.set("flowdev-powerloom-sql-data-shop-main", { "flowdev-powerloom.sql-local": "shop/main" });

    assert.equal(failureOf(await dev.service.remove(INSTANCE, true)).status, 404);
    assert.equal(docker.volumes.size, 3);
    assert.equal((await service.remove(INSTANCE, true)).ok, true);
    assert.deepEqual([...docker.volumes.keys()], ["flowdev-powerloom-sql-data-shop-main"]);
  });
});

describe("removing", () => {
  it("removes the container and keeps both volumes by default", async () => {
    const { docker, service } = await provisionedFixture();

    const outcome = await service.remove(INSTANCE, false);

    assert.equal(outcome.ok, true);
    assert.deepEqual(docker.removedContainers, [CONTAINER]);
    assert.equal(docker.volumes.size, 2);
  });

  it("removes the two volumes too with volumes=true", async () => {
    const { docker, service } = await provisionedFixture();

    await service.remove(INSTANCE, true);

    assert.equal(docker.volumes.size, 0);
  });

  it("leaves a volume of the name that doesn't carry the label", async () => {
    const { docker, service } = await provisionedFixture();

    docker.volumes.set("powerloom-sql-data-shop-main", {});

    await service.remove(INSTANCE, true);

    assert.deepEqual(docker.removedVolumes, ["powerloom-sql-backup-shop-main"]);
  });

  it("treats a container another call removed first as removed, and still removes the volumes", async () => {
    const { docker, service } = await provisionedFixture();

    docker.removeErrors.set(CONTAINER, Object.assign(new Error("No such container"), { statusCode: 404 }));

    const outcome = await service.remove(INSTANCE, true);

    assert.equal(outcome.ok, true);
    assert.equal(docker.volumes.size, 0);
  });

  it("answers 404 for an unknown instance and never removes a container without the label", async () => {
    const { docker, service } = localSqlFixture();

    docker.add(CONTAINER, {});

    assert.equal(failureOf(await service.remove(INSTANCE, true)).status, 404);
    assert.deepEqual(docker.removedContainers, []);
  });

  it("allows the instance to be provisioned again over its kept volumes, with the same password", async () => {
    const { docker, service } = await provisionedFixture();
    const first = await service.connection(INSTANCE);

    await service.remove(INSTANCE, false);

    const again = await service.provision(INSTANCE);

    assert.equal(again.ok && first.ok && again.value.password, first.ok ? first.value.password : "");
    assert.equal(docker.volumes.size, 2);
  });
});
