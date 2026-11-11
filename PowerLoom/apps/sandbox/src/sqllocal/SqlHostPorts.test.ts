import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { SQL_LOCAL_HOST_PORT_LABEL } from "./sqlLocalNames";
import { sqlPasswordOf } from "./sqlPassword";
import { CONTAINER, INSTANCE, TOKEN, localSqlFixture, provisionedFixture, type LocalSqlFixture } from "./testing/localSqlFixture";

const LOOPBACK_BINDING = (port: number) => ({ "1433/tcp": [{ HostIp: "127.0.0.1", HostPort: String(port) }] });

function failureOf(outcome: SqlLocalOutcome<unknown>): { status: number; reason: string; portTaken?: true } {
  assert.equal(outcome.ok, false);

  return outcome as unknown as { status: number; reason: string; portTaken?: true };
}

// A container as an earlier version of the service created it: no published port, no port label, its own image and memory limit.
async function legacyFixture(): Promise<LocalSqlFixture> {
  const fixture = await provisionedFixture();
  const container = fixture.docker.containers[0];
  const options = container.options!;

  delete container.labels[SQL_LOCAL_HOST_PORT_LABEL];
  delete options.ExposedPorts;
  delete options.HostConfig!.PortBindings;
  options.Image = "mssql-image:old";
  container.state = "running";
  options.HostConfig!.Memory = 3072 * 1024 * 1024;

  return fixture;
}

describe("provisioning with a host port", () => {
  it("publishes the first free port of the range on the loopback only, and labels the container with it", async () => {
    const { docker, service } = localSqlFixture();

    const outcome = await service.provision(INSTANCE);
    const options = docker.containers[0].options;

    assert.equal(outcome.ok && outcome.value.hostPort, 14330);
    assert.deepEqual(options?.HostConfig?.PortBindings, LOOPBACK_BINDING(14330));
    assert.deepEqual(options?.ExposedPorts, { "1433/tcp": {} });
    assert.equal(docker.containers[0].labels[SQL_LOCAL_HOST_PORT_LABEL], "14330");
  });

  it("keeps the label off the volumes, which cannot be relabelled", async () => {
    const { docker, service } = localSqlFixture();

    await service.provision(INSTANCE);

    assert.equal(docker.volumes.get("powerloom-sql-data-shop-main")?.[SQL_LOCAL_HOST_PORT_LABEL], undefined);
  });

  it("gives each instance its own port, lowest first", async () => {
    const { service } = localSqlFixture();

    const first = await service.provision(INSTANCE);
    const second = await service.provision({ vault: "shop", name: "other" });

    assert.deepEqual([first.ok && first.value.hostPort, second.ok && second.value.hostPort], [14330, 14331]);
  });

  it("skips the ports running containers publish, those of other stacks included", async () => {
    const { docker, service } = localSqlFixture();

    docker.foreignPorts.add(14330);
    docker.foreignPorts.add(14331);

    const outcome = await service.provision(INSTANCE);

    assert.equal(outcome.ok && outcome.value.hostPort, 14332);
  });

  it("publishes the port the call names, even outside the range", async () => {
    const { docker, service } = localSqlFixture();

    const outcome = await service.provision(INSTANCE, undefined, { hostPort: 15000 });

    assert.equal(outcome.ok && outcome.value.hostPort, 15000);
    assert.deepEqual(docker.containers[0].options?.HostConfig?.PortBindings, LOOPBACK_BINDING(15000));
  });

  it("refuses a named port another container publishes, before creating anything", async () => {
    const { docker, service } = localSqlFixture();

    docker.foreignPorts.add(15000);

    const failure = failureOf(await service.provision(INSTANCE, undefined, { hostPort: 15000 }));

    assert.equal(failure.status, 409);
    assert.match(failure.reason, /host port 15000 is in use/);
    assert.equal(docker.containers.length, 0);
    assert.equal(docker.volumes.size, 0);
  });

  it("refuses with 409 when the whole range is in use, before creating anything", async () => {
    const { docker, service } = localSqlFixture();

    [14330, 14331, 14332, 14333].forEach((port) => docker.foreignPorts.add(port));

    const failure = failureOf(await service.provision(INSTANCE));

    assert.equal(failure.status, 409);
    assert.match(failure.reason, /No free host port from 14330 to 14333/);
    assert.equal(docker.containers.length, 0);
    assert.equal(docker.volumes.size, 0);
  });

  it("uses the configured range", async () => {
    const { service } = localSqlFixture({ hostPortFirst: 20000, hostPortLast: 20009 });

    const outcome = await service.provision(INSTANCE);

    assert.equal(outcome.ok && outcome.value.hostPort, 20000);
  });

  it("moves on to the next port when a process outside Docker holds the one it picked", async () => {
    const { docker, service } = localSqlFixture();

    docker.busyPorts.add(14330);

    const outcome = await service.provision(INSTANCE);

    assert.equal(outcome.ok && outcome.value.hostPort, 14331);
    assert.equal(docker.containers.length, 1);
    assert.deepEqual(docker.removedContainers, [CONTAINER]);
  });

  it("refuses a named port that turns out to be held, and leaves no container behind", async () => {
    const { docker, service } = localSqlFixture();

    docker.busyPorts.add(15000);

    const failure = failureOf(await service.provision(INSTANCE, undefined, { hostPort: 15000 }));

    assert.equal(failure.status, 409);
    assert.equal(failure.portTaken, true);
    assert.equal(docker.containers.length, 0);
  });

  it("keeps the connection of PowerLoom's own tools: the container's name, port 1433 and the same password", async () => {
    const { service } = localSqlFixture();

    const outcome = await service.provision(INSTANCE);

    assert.equal(outcome.ok && outcome.value.host, CONTAINER);
    assert.equal(outcome.ok && outcome.value.port, 1433);
    assert.equal(outcome.ok && outcome.value.password, sqlPasswordOf(TOKEN, CONTAINER));
  });

  it("shows the port in the list and the connection, also while the container is stopped", async () => {
    const { docker, service } = await provisionedFixture();

    docker.containers[0].state = "exited";

    const listed = await service.list("shop");
    const connection = await service.connection(INSTANCE);

    assert.deepEqual(listed.map((instance) => [instance.state, instance.hostPort]), [["exited", 14330]]);
    assert.equal(connection.ok && connection.value.hostPort, 14330);
  });

  it("shows no port for a container that has none", async () => {
    const { service } = await legacyFixture();

    const connection = await service.connection(INSTANCE);

    assert.equal(connection.ok && connection.value.hostPort, null);
  });

  it("gives the label key its owner prefix", async () => {
    const { docker, service } = localSqlFixture({ ownerPrefix: "flowdev-" });

    await service.provision(INSTANCE);

    assert.equal(docker.containers[0].labels["flowdev-powerloom.sql-local.host-port"], "14330");
    assert.equal((await service.list("shop"))[0].hostPort, 14330);
  });
});

describe("publishing a port on an existing container", () => {
  it("recreates a container that has none, on the same volumes, with the image build (by id), memory limit, network and password it had", async () => {
    const { docker, service } = await legacyFixture();

    const outcome = await service.publishPort(INSTANCE);
    const options = docker.containers[0].options;

    assert.equal(outcome.ok && outcome.value.recreated, true);
    assert.equal(outcome.ok && outcome.value.previousHostPort, null);
    assert.equal(outcome.ok && outcome.value.hostPort, 14330);
    assert.equal(outcome.ok && outcome.value.state, "running");
    assert.deepEqual(docker.stoppedContainers, [CONTAINER]);
    assert.deepEqual(docker.removedContainers, [CONTAINER]);
    assert.equal(docker.containers.length, 1);
    assert.equal(options?.Image, "sha256:mssql-image:old");
    assert.equal(options?.HostConfig?.Memory, 3072 * 1024 * 1024);
    assert.equal(options?.HostConfig?.NetworkMode, "compose_default");
    assert.deepEqual(options?.HostConfig?.PortBindings, LOOPBACK_BINDING(14330));
    assert.deepEqual(options?.HostConfig?.Mounts?.map((mount) => mount.Source), ["powerloom-sql-data-shop-main", "powerloom-sql-backup-shop-main"]);
    assert.ok(options?.Env?.includes(`MSSQL_SA_PASSWORD=${sqlPasswordOf(TOKEN, CONTAINER)}`));
    assert.equal(docker.containers[0].labels[SQL_LOCAL_HOST_PORT_LABEL], "14330");
  });

  it("keeps both volumes, and with them the data, the backups and the template", async () => {
    const { docker, service } = await legacyFixture();

    await service.publishPort(INSTANCE);

    assert.deepEqual([...docker.volumes.keys()].sort(), ["powerloom-sql-backup-shop-main", "powerloom-sql-data-shop-main"]);
    assert.deepEqual(docker.removedVolumes, []);
  });

  it("publishes the port the call names", async () => {
    const { docker, service } = await legacyFixture();

    const outcome = await service.publishPort(INSTANCE, { hostPort: 15000 });

    assert.equal(outcome.ok && outcome.value.hostPort, 15000);
    assert.deepEqual(docker.containers[0].options?.HostConfig?.PortBindings, LOOPBACK_BINDING(15000));
  });

  it("leaves a container that has a port alone, and says so", async () => {
    const { docker, service } = await provisionedFixture();

    const outcome = await service.publishPort(INSTANCE);

    assert.equal(outcome.ok && outcome.value.recreated, false);
    assert.equal(outcome.ok && outcome.value.hostPort, 14330);
    assert.deepEqual(docker.stoppedContainers, []);
    assert.deepEqual(docker.removedContainers, []);
  });

  it("leaves it alone when the port asked for is the one it has", async () => {
    const { docker, service } = await provisionedFixture();

    const outcome = await service.publishPort(INSTANCE, { hostPort: 14330 });

    assert.equal(outcome.ok && outcome.value.recreated, false);
    assert.deepEqual(docker.stoppedContainers, []);
  });

  it("moves a container to another port when one is asked for, and reports the old one", async () => {
    const { docker, service } = await provisionedFixture();

    const outcome = await service.publishPort(INSTANCE, { hostPort: 15000 });

    assert.equal(outcome.ok && outcome.value.recreated, true);
    assert.equal(outcome.ok && outcome.value.previousHostPort, 14330);
    assert.equal(outcome.ok && outcome.value.hostPort, 15000);
    assert.deepEqual(docker.containers[0].options?.HostConfig?.PortBindings, LOOPBACK_BINDING(15000));
  });

  it("recreates a container that is stopped and leaves it stopped, as it was", async () => {
    const { docker, service } = await legacyFixture();

    docker.containers[0].state = "exited";
    docker.startFailures.push(new Error("must not be started"));

    const outcome = await service.publishPort(INSTANCE);

    assert.equal(outcome.ok && outcome.value.recreated, true);
    assert.equal(outcome.ok && outcome.value.hostPort, 14330);
    assert.equal(outcome.ok && outcome.value.state, "created");
    assert.deepEqual(docker.stoppedContainers, []);
    assert.deepEqual(docker.removedContainers, [CONTAINER]);
    assert.equal(docker.startFailures.length, 1);
  });

  it("waits for SQL Server and answers starting while it does not accept connections", async () => {
    const { sql, service } = await legacyFixture();

    sql.ready = false;

    const outcome = await service.publishPort(INSTANCE);

    assert.equal(outcome.ok && outcome.value.state, "starting");
  });

  it("refuses a named port another container publishes, and does not touch the container", async () => {
    const { docker, service } = await legacyFixture();

    docker.foreignPorts.add(15000);

    const failure = failureOf(await service.publishPort(INSTANCE, { hostPort: 15000 }));

    assert.equal(failure.status, 409);
    assert.deepEqual(docker.stoppedContainers, []);
    assert.deepEqual(docker.removedContainers, []);
  });

  it("starts the old container again as it was when the new one won't start on the port", async () => {
    const { docker, service } = await legacyFixture();

    docker.busyPorts.add(15000);

    const failure = failureOf(await service.publishPort(INSTANCE, { hostPort: 15000 }));
    const container = docker.containers[0];

    assert.equal(failure.status, 409);
    assert.match(failure.reason, /created again as it was \(running, without a port\): nothing changed/);
    assert.equal(docker.containers.length, 1);
    assert.equal(container.state, "running");
    assert.equal(container.options?.Image, "sha256:mssql-image:old");
    assert.equal(container.options?.HostConfig?.PortBindings, undefined);
    assert.equal(docker.volumes.size, 2);
  });

  it("tries the next free port when the one picked is held outside Docker", async () => {
    const { docker, service } = await legacyFixture();

    docker.busyPorts.add(14330);

    const outcome = await service.publishPort(INSTANCE);

    assert.equal(outcome.ok && outcome.value.hostPort, 14331);
    assert.equal(docker.containers.length, 1);
  });

  it("answers 404 for an unknown instance", async () => {
    const { docker, service } = localSqlFixture();

    const failure = failureOf(await service.publishPort(INSTANCE));

    assert.equal(failure.status, 404);
    assert.deepEqual(docker.stoppedContainers, []);
  });

  it("never touches a container without the label", async () => {
    const { docker, service } = localSqlFixture();

    docker.add(CONTAINER, {});

    assert.equal(failureOf(await service.publishPort(INSTANCE)).status, 404);
    assert.deepEqual(docker.removedContainers, []);
  });
});

describe("host ports that stopped containers hold", () => {
  it("skips the port a stopped container of another owner prefix has bound", async () => {
    const { docker, service } = localSqlFixture();

    docker.add("flowdev-powerloom-sql-shop-main", { "flowdev-powerloom.sql-local": "shop/main", "flowdev-powerloom.sql-local.vault": "shop" }, "exited").boundPorts = [14330];

    const outcome = await service.provision(INSTANCE);

    assert.equal(outcome.ok && outcome.value.hostPort, 14331);
  });

  it("skips the port any other stopped container has bound, labelled or not", async () => {
    const { docker, service } = localSqlFixture();

    docker.add("some-database", {}, "exited").boundPorts = [14330, 14331];

    const outcome = await service.provision(INSTANCE);

    assert.equal(outcome.ok && outcome.value.hostPort, 14332);
  });

  it("refuses a named port that a stopped container has bound", async () => {
    const { docker, service } = localSqlFixture();

    docker.add("some-database", {}, "created").boundPorts = [15000];

    const failure = failureOf(await service.provision(INSTANCE, undefined, { hostPort: 15000 }));

    assert.equal(failure.status, 409);
    assert.equal(docker.containers.length, 1);
  });

  it("counts a stopped container that vanished between the list and the inspect as holding no port", async () => {
    const { docker, service } = localSqlFixture();

    docker.add("gone-meanwhile", {}, "exited").boundPorts = [14330];
    docker.inspectErrors.set("gone-meanwhile", Object.assign(new Error("No such container: gone-meanwhile"), { statusCode: 404 }));

    const outcome = await service.provision(INSTANCE);

    assert.equal(outcome.ok && outcome.value.hostPort, 14330);
  });

  it("does not hide an inspect error that is not a 404", async () => {
    const { docker, service } = localSqlFixture();

    docker.add("broken", {}, "exited");
    docker.inspectErrors.set("broken", Object.assign(new Error("daemon error"), { statusCode: 500 }));

    await assert.rejects(() => service.provision(INSTANCE), /daemon error/);
    assert.equal(docker.containers.length, 1);
  });

  it("counts the port of its own stopped instance as taken, so another instance does not get it", async () => {
    const { docker, service } = await provisionedFixture();

    docker.containers[0].state = "exited";

    const second = await service.provision({ vault: "shop", name: "other" });

    assert.equal(second.ok && second.value.hostPort, 14331);
  });
});

describe("the port a connection remembers", () => {
  it("is published when it is free, even outside the range", async () => {
    const { service } = localSqlFixture();

    const outcome = await service.provision(INSTANCE, undefined, { preferredHostPort: 15000 });

    assert.equal(outcome.ok && outcome.value.hostPort, 15000);
  });

  it("gives way to the range when another container has it now", async () => {
    const { docker, service } = localSqlFixture();

    docker.foreignPorts.add(14330);

    const outcome = await service.provision(INSTANCE, undefined, { preferredHostPort: 14330 });

    assert.equal(outcome.ok && outcome.value.hostPort, 14331);
  });

  it("is overruled by a port the call names", async () => {
    const { service } = localSqlFixture();

    const outcome = await service.provision(INSTANCE, undefined, { hostPort: 15001, preferredHostPort: 15000 });

    assert.equal(outcome.ok && outcome.value.hostPort, 15001);
  });

  it("is what a recreated container gets, when it is free", async () => {
    const { service } = await legacyFixture();

    const outcome = await service.publishPort(INSTANCE, { preferredHostPort: 15000 });

    assert.equal(outcome.ok && outcome.value.hostPort, 15000);
  });
});

describe("a recreate that goes wrong", () => {
  it("creates the old container again as it was when Docker refuses the new one for a reason that is not the port, and says so", async () => {
    const { docker, service } = await legacyFixture();

    docker.createFailures.push(new Error("no space left on device"));

    const failure = failureOf(await service.publishPort(INSTANCE));
    const container = docker.containers[0];

    assert.equal(failure.status, 422);
    assert.match(failure.reason, /The new container could not be started \(no space left on device\)/);
    assert.match(failure.reason, /created again as it was \(running, without a port\): nothing changed/);
    assert.equal(docker.containers.length, 1);
    assert.equal(container.state, "running");
    assert.equal(container.options?.Image, "sha256:mssql-image:old");
    assert.equal(container.options?.HostConfig?.PortBindings, undefined);
    assert.equal(docker.volumes.size, 2);
  });

  it("creates the old container again when the new one is created but won't start", async () => {
    const { docker, service } = await legacyFixture();

    docker.startFailures.push(new Error("start failed"));

    const failure = failureOf(await service.publishPort(INSTANCE));

    assert.equal(failure.status, 422);
    assert.match(failure.reason, /start failed/);
    assert.match(failure.reason, /created again as it was \(running, without a port\)/);
    assert.equal(docker.containers.length, 1);
    assert.equal(docker.containers[0].state, "running");
  });

  it("says plainly that the server is not running and has no container when the old one can't be created again either", async () => {
    const { docker, service } = await legacyFixture();

    docker.createFailures.push(new Error("daemon is busy"), new Error("daemon is still busy"));

    const failure = failureOf(await service.publishPort(INSTANCE));

    assert.equal(failure.status, 422);
    assert.match(failure.reason, /daemon is busy/);
    assert.match(failure.reason, /could NOT be created again either \(daemon is still busy\)/);
    assert.match(failure.reason, /the server is not running and has no container/);
    assert.match(failure.reason, /still on their volumes: sql_local_provision with the same name/);
    assert.equal(docker.containers.length, 0);
    assert.equal(docker.volumes.size, 2);
  });

  it("recreates a stopped container as stopped when the new one fails", async () => {
    const { docker, service } = await legacyFixture();

    docker.containers[0].state = "exited";
    docker.createFailures.push(new Error("no space left on device"));

    const failure = failureOf(await service.publishPort(INSTANCE));

    assert.match(failure.reason, /created again as it was \(stopped, without a port\)/);
    assert.equal(docker.containers[0].state, "created");
  });

  it("refuses without touching anything when the container can't be stopped", async () => {
    const { docker, service } = await legacyFixture();

    docker.failStopWith = Object.assign(new Error("permission denied"), { statusCode: 500 });

    const failure = failureOf(await service.publishPort(INSTANCE));

    assert.equal(failure.status, 422);
    assert.match(failure.reason, /could not be stopped \(permission denied\): nothing was changed/);
    assert.deepEqual(docker.removedContainers, []);
    assert.equal(docker.containers[0].state, "running");
  });
});

describe("the text of a recreate that fell back", () => {
  it("says the old container came back with its old port when it had one", async () => {
    const { docker, service } = await provisionedFixture();

    docker.createFailures.push(new Error("no space left on device"));

    const failure = failureOf(await service.publishPort(INSTANCE, { hostPort: 15000 }));

    assert.match(failure.reason, /created again as it was \(running, with its old port 14330\): nothing changed/);
    assert.equal(docker.containers[0].labels[SQL_LOCAL_HOST_PORT_LABEL], "14330");
  });
});
