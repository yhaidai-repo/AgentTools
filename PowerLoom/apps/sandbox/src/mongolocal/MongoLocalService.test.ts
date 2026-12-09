import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SqlLocalOutcome } from "../sqllocal/models/SqlLocalOutcome";
import { MONGO_LOCAL_LABEL, MONGO_LOCAL_VAULT_LABEL } from "./mongoLocalNames";
import { mongoKeyFileOf, mongoPasswordOf } from "./mongoSecrets";
import { CONTAINER, INSTANCE, TOKEN, mongoLocalFixture, provisionedMongoFixture } from "./testing/mongoLocalFixture";

function failureOf(outcome: SqlLocalOutcome<unknown>): { status: number; reason: string } {
  assert.equal(outcome.ok, false);

  return outcome as unknown as { status: number; reason: string };
}

describe("provisioning", () => {
  it("creates a labelled volume and a container on the service's network, publishing a loopback port", async () => {
    const { docker, service } = mongoLocalFixture();

    const outcome = await service.provision(INSTANCE);
    const container = docker.containers[0];

    assert.equal(outcome.ok, true);
    assert.deepEqual([...docker.volumes.keys()], ["powerloom-mongo2-data-4-shop-main"]);
    assert.equal(docker.volumes.get("powerloom-mongo2-data-4-shop-main")?.[MONGO_LOCAL_LABEL], "shop/main");
    assert.equal(container.name, CONTAINER);
    assert.equal(container.options?.Image, "mongo-image:test");
    assert.equal(container.options?.Labels?.[MONGO_LOCAL_LABEL], "shop/main");
    assert.equal(container.options?.Labels?.[MONGO_LOCAL_VAULT_LABEL], "shop");
    assert.equal(container.options?.HostConfig?.NetworkMode, "compose_default");
    assert.deepEqual(container.options?.HostConfig?.RestartPolicy, { Name: "unless-stopped" });
    assert.equal(container.options?.HostConfig?.Memory, 1024 * 1024 * 1024);
    assert.deepEqual(container.options?.HostConfig?.PortBindings, { "27017/tcp": [{ HostIp: "127.0.0.1", HostPort: "27100" }] });
    assert.deepEqual(container.options?.HostConfig?.Mounts?.map((mount) => [mount.Source, mount.Target]), [["powerloom-mongo2-data-4-shop-main", "/data/db"]]);
  });

  it("starts mongod as a one-node replica set with a key file", async () => {
    const { docker, service } = mongoLocalFixture();

    await service.provision(INSTANCE);

    const script = [docker.containers[0].options?.Entrypoint ?? ""].flat().join(" ");

    assert.match(script, /--replSet rs0/);
    assert.match(script, /--keyFile \/tmp\/mongo-keyfile/);
    assert.match(script, /chmod 400/);
  });

  it("answers with the connection: the container's name as host, port 27017, the root user, the derived password and the replica set", async () => {
    const { service } = mongoLocalFixture();

    const outcome = await service.provision(INSTANCE);

    assert.equal(outcome.ok && outcome.value.host, CONTAINER);
    assert.equal(outcome.ok && outcome.value.port, 27017);
    assert.equal(outcome.ok && outcome.value.user, "powerloom");
    assert.equal(outcome.ok && outcome.value.password, mongoPasswordOf(TOKEN, CONTAINER));
    assert.equal(outcome.ok && outcome.value.replicaSet, "rs0");
    assert.equal(outcome.ok && outcome.value.hostPort, 27100);
    assert.equal(outcome.ok && outcome.value.state, "running");
  });

  it("hands the same password to Mongo and to the answer, and keeps both secrets out of the labels", async () => {
    const { docker, service } = mongoLocalFixture();

    const outcome = await service.provision(INSTANCE);
    const password = outcome.ok ? outcome.value.password : "";
    const labels = JSON.stringify(docker.containers[0].options?.Labels);

    assert.ok(docker.containers[0].options?.Env?.includes(`MONGO_INITDB_ROOT_PASSWORD=${password}`));
    assert.ok(docker.containers[0].options?.Env?.includes(`MONGO_KEYFILE=${mongoKeyFileOf(TOKEN, CONTAINER)}`));
    assert.equal(labels.includes(password), false);
  });

  it("makes the server a replica set named after the container, with the password in the environment and not in the script", async () => {
    const { docker, service } = mongoLocalFixture();

    const outcome = await service.provision(INSTANCE);
    const initiate = docker.execs.find((call) => call.argv.join(" ").includes("replSetInitiate"));
    const password = outcome.ok ? outcome.value.password : "";

    assert.ok(initiate);
    assert.match(initiate.argv.join(" "), new RegExp(`host: "${CONTAINER}:27017"`));
    assert.ok(initiate.env.includes(`MONGO_PASSWORD=${password}`));
    assert.equal(initiate.argv.join(" ").includes(password), false);
  });

  it("refuses with 422 when Mongo does not accept a sign-in in time, without initiating the replica set, and leaves no container so the call can be repeated", async () => {
    const { docker, service } = mongoLocalFixture();

    docker.responder = () => ({ exitCode: 1, stderr: "connection refused" });

    const failure = failureOf(await service.provision(INSTANCE));

    assert.equal(failure.status, 422);
    assert.match(failure.reason, /still starting/);
    assert.equal(docker.execs.some((call) => call.argv.join(" ").includes("replSetInitiate")), false);
    assert.deepEqual(docker.removedContainers, [CONTAINER]);
    assert.deepEqual([...docker.volumes.keys()], ["powerloom-mongo2-data-4-shop-main"]);

    docker.responder = () => ({});

    assert.equal((await service.provision(INSTANCE)).ok, true);
  });

  it("waits through the image's first start, when a temporary mongod answers a ping but has no replica set yet, and then makes the replica set", async () => {
    const { docker, service } = mongoLocalFixture({}, { attempts: 5, pauseMs: 0 });
    let statusCalls = 0;

    docker.responder = (call) => {
      if (!call.argv.join(" ").includes("replSetInitiate")) {
        return {};
      }

      statusCalls += 1;

      return statusCalls <= 1 ? { exitCode: 1, stderr: "MongoServerError[NoReplicationEnabled]: not running with --replSet" } : statusCalls === 2 ? { exitCode: 1, stderr: "MongoNetworkError: connect ECONNREFUSED 127.0.0.1:27017" } : {};
    };

    const outcome = await service.provision(INSTANCE);

    assert.equal(outcome.ok, true);
    assert.equal(statusCalls, 3);
    assert.deepEqual(docker.removedContainers, []);
  });

  it("gives up with mongosh's answer when the replica set is never ready, and removes the container", async () => {
    const { docker, service } = mongoLocalFixture();

    docker.responder = (call) => (call.argv.join(" ").includes("replSetInitiate") ? { exitCode: 1, stderr: "MongoServerError[NoReplicationEnabled]: not running with --replSet" } : {});

    const failure = failureOf(await service.provision(INSTANCE));

    assert.equal(failure.status, 422);
    assert.match(failure.reason, /NoReplicationEnabled/);
    assert.deepEqual(docker.removedContainers, [CONTAINER]);
  });

  it("refuses with mongosh's answer when the replica set can't be made, without printing the password", async () => {
    const { docker, service } = mongoLocalFixture();

    docker.responder = (call) => (call.argv.join(" ").includes("replSetInitiate") ? { exitCode: 1, stderr: "MongoServerError: not allowed" } : {});

    const failure = failureOf(await service.provision(INSTANCE));

    assert.equal(failure.status, 422);
    assert.match(failure.reason, /not a replica set yet \(MongoServerError: not allowed\)/);
    assert.deepEqual(docker.removedContainers, [CONTAINER]);
    assert.equal(failure.reason.includes(mongoPasswordOf(TOKEN, CONTAINER)), false);
  });

  it("pulls the image only when the service doesn't have it", async () => {
    const { docker, service } = mongoLocalFixture();

    await service.provision(INSTANCE);
    assert.deepEqual(docker.pulled, ["mongo-image:test"]);

    await service.remove(INSTANCE, false);
    await service.provision(INSTANCE);
    assert.deepEqual(docker.pulled, ["mongo-image:test"]);
  });

  it("refuses a name that already has a container", async () => {
    const { service } = await provisionedMongoFixture();

    const failure = failureOf(await service.provision(INSTANCE));

    assert.equal(failure.status, 409);
    assert.match(failure.reason, /exists already/);
  });

  it("refuses to adopt a container with the name that is not an instance", async () => {
    const { docker, service } = mongoLocalFixture();

    docker.add(CONTAINER, {});

    const failure = failureOf(await service.provision(INSTANCE));

    assert.equal(failure.status, 409);
    assert.match(failure.reason, /is not a Local Mongo instance/);
  });

  it("takes the next free port when the first is held, and refuses a named port that is taken", async () => {
    const { docker, service } = mongoLocalFixture();

    docker.busyPorts.add(27100);

    const next = await service.provision(INSTANCE);
    const named = failureOf(await service.provision({ vault: "shop", name: "other" }, undefined, { hostPort: 27101 }));

    assert.equal(next.ok && next.value.hostPort, 27101);
    assert.equal(named.status, 409);
  });

  it("uses the memory limit the call names", async () => {
    const { docker, service } = mongoLocalFixture();

    await service.provision(INSTANCE, 4096);

    assert.equal(docker.containers[0].options?.HostConfig?.Memory, 4096 * 1024 * 1024);
  });
});

describe("the secrets", () => {
  it("differ per container and per purpose, and the key file is base64 of the length Mongo accepts", () => {
    assert.notEqual(mongoPasswordOf(TOKEN, "a"), mongoPasswordOf(TOKEN, "b"));
    assert.notEqual(mongoPasswordOf("one", "a"), mongoPasswordOf("two", "a"));
    assert.equal(mongoPasswordOf(TOKEN, "a"), mongoPasswordOf(TOKEN, "a"));
    assert.match(mongoPasswordOf(TOKEN, "a"), /^[0-9a-f]{40}$/);
    assert.match(mongoKeyFileOf(TOKEN, "a"), /^[A-Za-z0-9+/]+=*$/);
    assert.ok(mongoKeyFileOf(TOKEN, "a").length >= 6 && mongoKeyFileOf(TOKEN, "a").length <= 1024);
  });
});

describe("listing", () => {
  it("lists the vault's instances with their port and state, never a password", async () => {
    const { docker, service } = await provisionedMongoFixture();

    docker.add("stranger", {});
    await service.provision({ vault: "other", name: "main" });

    const listed = await service.list("shop");

    assert.deepEqual(listed.map((instance) => [instance.vault, instance.name, instance.host, instance.state, instance.hostPort]), [["shop", "main", CONTAINER, "running", 27100]]);
    assert.equal(JSON.stringify(listed).includes(mongoPasswordOf(TOKEN, CONTAINER)), false);
    assert.equal((await service.list("")).length, 2);
  });

  it("vouches only for running containers under the name their label derives, with their address", async () => {
    const { docker, service } = await provisionedMongoFixture();

    docker.add("powerloom-mongo-fake-fake", { [MONGO_LOCAL_LABEL]: "shop/other" });
    await service.provision({ vault: "shop", name: "stopped" });
    await service.setRunning({ vault: "shop", name: "stopped" }, false);

    const hosts = await service.provisionedHosts();

    assert.deepEqual(hosts.map((entry) => entry.host), [CONTAINER]);
    assert.match(hosts[0].address, /^172\.18\.0\.\d+$/);
  });
});

describe("start, stop and remove", () => {
  it("stops a running server and starts it again, finding the replica set on the restart", async () => {
    const { docker, service } = await provisionedMongoFixture();
    const initiations = () => docker.execs.filter((call) => call.argv.join(" ").includes("replSetInitiate")).length;

    const stopped = await service.setRunning(INSTANCE, false);
    const started = await service.setRunning(INSTANCE, true);

    assert.equal(stopped.ok && stopped.value.state, "exited");
    assert.equal(started.ok && started.value.state, "running");
    assert.equal(initiations(), 2);
  });

  it("leaves a server that is in the state asked for as it is", async () => {
    const { docker, service } = await provisionedMongoFixture();
    const execs = docker.execs.length;

    const started = await service.setRunning(INSTANCE, true);

    assert.equal(started.ok && started.value.state, "running");
    assert.equal(docker.stoppedContainers.length, 0);
    assert.ok(docker.execs.length > execs);
  });

  it("answers 404 for an unknown server", async () => {
    const { service } = mongoLocalFixture();

    assert.equal(failureOf(await service.setRunning(INSTANCE, true)).status, 404);
    assert.equal(failureOf(await service.remove(INSTANCE, false)).status, 404);
  });

  it("removes the container and keeps the volume unless asked", async () => {
    const { docker, service } = await provisionedMongoFixture();

    const kept = await service.remove(INSTANCE, false);

    assert.equal(kept.ok, true);
    assert.deepEqual(docker.removedContainers, [CONTAINER]);
    assert.deepEqual(docker.removedVolumes, []);

    await service.provision(INSTANCE);
    await service.remove(INSTANCE, true);

    assert.deepEqual(docker.removedVolumes, ["powerloom-mongo2-data-4-shop-main"]);
  });

  it("does not remove a volume that does not carry the instance's label", async () => {
    const { docker, service } = await provisionedMongoFixture();

    docker.volumes.set("powerloom-mongo2-data-4-shop-main", { [MONGO_LOCAL_LABEL]: "someone/else" });
    await service.remove(INSTANCE, true);

    assert.deepEqual(docker.removedVolumes, []);
  });
});

describe("the owner prefix", () => {
  it("leads the container, volume and label key, so another stack never sees the instance", async () => {
    const { docker, service } = mongoLocalFixture({ ownerPrefix: "wtit-" });

    await service.provision(INSTANCE);

    assert.equal(docker.containers[0].name, "wtit-powerloom-mongo2-4-shop-main");
    assert.deepEqual([...docker.volumes.keys()], ["wtit-powerloom-mongo2-data-4-shop-main"]);
    assert.equal(docker.containers[0].options?.Labels?.["wtit-powerloom.mongo-local"], "shop/main");
    assert.equal((await mongoLocalFixture().service.list("")).length, 0);
  });
});

describe("instances whose vault and name read alike", () => {
  const FIRST = { vault: "a-b", name: "c" };
  const SECOND = { vault: "a", name: "b-c" };
  const labelsOf = (instance: { vault: string; name: string }) => ({ [MONGO_LOCAL_LABEL]: `${instance.vault}/${instance.name}`, [MONGO_LOCAL_VAULT_LABEL]: instance.vault });

  it("gives each its own container and volume and its own password", async () => {
    const { docker, service } = mongoLocalFixture();

    const first = await service.provision(FIRST);
    const second = await service.provision(SECOND);

    assert.equal(first.ok && second.ok, true);
    assert.equal(new Set(docker.containers.map((container) => container.name)).size, 2);
    assert.equal(docker.volumes.size, 2);
    assert.notEqual(first.ok && first.value.password, second.ok && second.value.password);
  });

  it("keeps the data of one apart from the other after the first is removed without its volume", async () => {
    const { docker, service } = mongoLocalFixture();

    await service.provision(FIRST);
    await service.remove(FIRST, false);
    await service.provision(SECOND);

    const mounts = docker.containers.map((container) => container.options?.HostConfig?.Mounts?.[0]?.Source);

    assert.deepEqual([...docker.volumes.keys()].length, 2);
    assert.notEqual(mounts[mounts.length - 1], "powerloom-mongo2-data-3-a-b-c");
  });

  it("finds, stops and removes an instance created under the legacy name, with the password it always had", async () => {
    const { docker, service } = mongoLocalFixture();
    const legacy = "powerloom-mongo-shop-main";

    docker.add(legacy, labelsOf(INSTANCE));
    docker.volumes.set("powerloom-mongo-data-shop-main", labelsOf(INSTANCE));

    const connection = await service.connection(INSTANCE);
    const stopped = await service.setRunning(INSTANCE, false);
    const removed = await service.remove(INSTANCE, true);

    assert.equal(connection.ok && connection.value.host, legacy);
    assert.equal(connection.ok && connection.value.password, mongoPasswordOf(TOKEN, legacy));
    assert.equal(stopped.ok && stopped.value.state, "exited");
    assert.equal(removed.ok, true);
    assert.deepEqual(docker.stoppedContainers, [legacy]);
    assert.deepEqual(docker.removedContainers, [legacy]);
    assert.deepEqual(docker.removedVolumes, ["powerloom-mongo-data-shop-main"]);
  });

  it("trusts a running legacy container by its legacy name", async () => {
    const { docker, service } = mongoLocalFixture();

    docker.add("powerloom-mongo-shop-main", labelsOf(INSTANCE));

    assert.deepEqual((await service.provisionedHosts()).map((entry) => entry.host), ["powerloom-mongo-shop-main"]);
  });

  it("picks up the legacy volume of the same instance again", async () => {
    const { docker, service } = mongoLocalFixture();

    docker.volumes.set("powerloom-mongo-data-shop-main", labelsOf(INSTANCE));
    await service.provision(INSTANCE);

    assert.deepEqual([...docker.volumes.keys()], ["powerloom-mongo-data-shop-main"]);
    assert.equal(docker.containers[0].options?.HostConfig?.Mounts?.[0]?.Source, "powerloom-mongo-data-shop-main");
  });

  it("does not mount a legacy volume that carries another instance's labels", async () => {
    const { docker, service } = mongoLocalFixture();

    docker.volumes.set("powerloom-mongo-data-a-b-c", labelsOf(SECOND));
    await service.provision(FIRST);

    assert.equal(docker.containers[0].options?.HostConfig?.Mounts?.[0]?.Source, "powerloom-mongo2-data-3-a-b-c");
  });

  it("refuses with 409 to mount an existing volume that does not carry the instance's label", async () => {
    const { docker, service } = mongoLocalFixture();

    docker.volumes.set("powerloom-mongo2-data-4-shop-main", labelsOf({ vault: "other", name: "main" }));

    const failure = failureOf(await service.provision(INSTANCE));

    assert.equal(failure.status, 409);
    assert.equal(docker.containers.length, 0);
  });
});
