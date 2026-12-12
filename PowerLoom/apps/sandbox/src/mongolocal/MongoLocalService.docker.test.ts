import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { after, before, describe, it } from "node:test";
import Docker from "dockerode";
import { MongoClient, type Document } from "mongodb";
import type { SqlInstanceName } from "../sqllocal/models/SqlInstanceName";
import type { MongoConnection } from "./models/MongoConnection";
import type { MongoLocalConfig } from "./models/MongoLocalConfig";
import { MongoLocalService } from "./MongoLocalService";

// The real thing, against real Docker (opt-in: SANDBOX_DOCKER_IT=1): a throwaway Mongo (owner prefix "mltest-", its own
// network, a port of its own range) is provisioned through the service, and a client on this PC proves what stage 2's
// mongo_write relies on: the server is a one-node replica set, a multi-document transaction commits, and one that fails is
// rolled back whole. Everything it made is removed at the end. Needs the mongo image (MONGO_LOCAL_IT_IMAGE, default mongo:7).
const enabled = process.env.SANDBOX_DOCKER_IT === "1";
const OWNER_PREFIX = "mltest-";
const NETWORK = `${OWNER_PREFIX}net`;
const INSTANCE: SqlInstanceName = { vault: "ittest", name: "tx" };
const CONTAINER = `${OWNER_PREFIX}powerloom-mongo2-6-ittest-tx`;
const VOLUME = `${OWNER_PREFIX}powerloom-mongo2-data-6-ittest-tx`;
const docker = new Docker();

// Every document of the test has a string id of its own.
type Row = Document & { _id: string };

const config: MongoLocalConfig = { token: "mltest-token", image: process.env.MONGO_LOCAL_IT_IMAGE || "mongo:7", network: NETWORK, memoryMb: 1024, ownerPrefix: OWNER_PREFIX, hostPortFirst: 27300, hostPortLast: 27310 };

function hostUrlOf(connection: MongoConnection): string {
  return `mongodb://${connection.user}:${encodeURIComponent(connection.password)}@127.0.0.1:${connection.hostPort}/?authSource=admin&directConnection=true`;
}

describe("a Local Mongo server provisioned for real", { skip: !enabled, timeout: 300_000 }, () => {
  const service = new MongoLocalService(docker, config, { attempts: 90, pauseMs: 2000 }, { attempts: 60, pauseMs: 2000 });
  let connection: MongoConnection;
  let client: MongoClient;

  async function reconnect(): Promise<void> {
    await client?.close().catch(() => undefined);
    client = new MongoClient(hostUrlOf(connection), { serverSelectionTimeoutMS: 30_000 });
    await client.connect();
  }

  before(async () => {
    await removeLeftovers();
    await docker.createNetwork({ Name: NETWORK, Labels: { "powerloom.it": "mongo-local" } });

    const provisioned = await service.provision(INSTANCE);

    assert.ok(provisioned.ok, provisioned.ok ? "" : provisioned.reason);
    connection = provisioned.value;
    await reconnect();
  });

  after(async () => {
    await client?.close().catch(() => undefined);
    await removeLeftovers();
  });

  it("is a running one-node replica set that the PC reaches on its loopback port", () => {
    assert.equal(connection.state, "running");
    assert.equal(connection.replicaSet, "rs0");
    assert.equal(connection.host, CONTAINER);
    assert.ok(connection.hostPort !== null && connection.hostPort >= 27300 && connection.hostPort <= 27310);
  });

  it("is a primary of the replica set rs0", async () => {
    const hello = await client.db("admin").command({ hello: 1 });

    assert.equal(hello.setName, "rs0");
    assert.equal(hello.isWritablePrimary, true);
  });

  it("refuses a client that signs in with another password", async () => {
    const stranger = new MongoClient(hostUrlOf({ ...connection, password: "wrong" }), { serverSelectionTimeoutMS: 15_000 });

    await assert.rejects(async () => {
      await stranger.connect();
      await stranger.db("app").collection<Row>("orders").findOne({});
    });
    await stranger.close().catch(() => undefined);
  });

  it("commits a multi-document transaction across two collections", async () => {
    const database = client.db("app");

    await database.createCollection("orders");
    await database.createCollection("order_lines");

    const session = client.startSession();

    try {
      await session.withTransaction(async () => {
        await database.collection<Row>("orders").insertOne({ _id: "o-1", status: "open" }, { session });
        await database.collection<Row>("order_lines").insertMany([{ _id: "l-1", order: "o-1", sku: "a" }, { _id: "l-2", order: "o-1", sku: "b" }], { session });
      });
    } finally {
      await session.endSession();
    }

    assert.equal(await database.collection<Row>("orders").countDocuments({ _id: "o-1" }), 1);
    assert.equal(await database.collection<Row>("order_lines").countDocuments({ order: "o-1" }), 2);
  });

  it("rolls a transaction back whole when it fails, and when it is aborted on purpose", async () => {
    const database = client.db("app");
    const session = client.startSession();

    try {
      await assert.rejects(session.withTransaction(async () => {
        await database.collection<Row>("orders").insertOne({ _id: "o-2", status: "open" }, { session });
        await database.collection<Row>("order_lines").insertOne({ _id: "l-3", order: "o-2", sku: "c" }, { session });
        await database.collection<Row>("orders").insertOne({ _id: "o-1", status: "duplicate key" }, { session });
      }), /duplicate key/i);

      session.startTransaction();
      await database.collection<Row>("orders").insertOne({ _id: "o-3", status: "dry run" }, { session });
      assert.equal(await database.collection<Row>("orders").countDocuments({ _id: "o-3" }, { session }), 1);
      await session.abortTransaction();
    } finally {
      await session.endSession();
    }

    assert.equal(await database.collection<Row>("orders").countDocuments({ _id: { $in: ["o-2", "o-3"] } }), 0);
    assert.equal(await database.collection<Row>("order_lines").countDocuments({ order: "o-2" }), 0);
    assert.equal(await database.collection<Row>("orders").countDocuments({ _id: "o-1" }), 1);
  });

  it("is reached by its name on the instances' network, the way an agent's container does, with the string PowerLoom saves", async () => {
    const url = `mongodb://${connection.user}:${encodeURIComponent(connection.password)}@${connection.host}:${connection.port}/?authSource=admin&directConnection=true`;
    const script = 'const s = db.getSiblingDB("app"); print("orders=" + s.orders.countDocuments({ _id: "o-1" }) + " primary=" + db.hello().isWritablePrimary)';
    const output = await runOnNetwork(["mongosh", url, "--quiet", "--eval", script]);

    assert.match(output, /orders=1 primary=true/);
  });

  it("is vouched for as a host while it runs, and not while it is stopped", async () => {
    const running = await service.provisionedHosts();
    const stopped = await service.setRunning(INSTANCE, false);
    const whileStopped = await service.provisionedHosts();

    assert.deepEqual(running.map((entry) => entry.host), [CONTAINER]);
    assert.match(running[0].address, /^\d+\.\d+\.\d+\.\d+$/);
    assert.equal(stopped.ok && stopped.value.state, "exited");
    assert.deepEqual(whileStopped, []);
  });

  it("starts again as the same replica set with its data, and is found, not initiated again", async () => {
    const started = await service.setRunning(INSTANCE, true);

    assert.ok(started.ok, started.ok ? "" : started.reason);
    assert.equal(started.value.state, "running");
    await reconnect();

    const hello = await client.db("admin").command({ hello: 1 });

    assert.equal(hello.isWritablePrimary, true);
    assert.equal(await client.db("app").collection<Row>("orders").countDocuments({ _id: "o-1" }), 1);
  });

  it("keeps its data volume when removed, and takes it up again when provisioned under the same name", async () => {
    await client.close();

    const removed = await service.remove(INSTANCE, false);
    const volumeKept = await docker.getVolume(VOLUME).inspect();
    const again = await service.provision(INSTANCE);

    assert.equal(removed.ok, true);
    assert.equal(volumeKept.Name, VOLUME);
    assert.ok(again.ok, again.ok ? "" : again.reason);
    connection = again.value;
    await reconnect();
    assert.equal(await client.db("app").collection<Row>("orders").countDocuments({ _id: "o-1" }), 1);
  });

  it("is gone with its volume when removed with it", async () => {
    await client.close();

    const removed = await service.remove(INSTANCE, true);

    assert.equal(removed.ok, true);
    assert.deepEqual(await service.list("ittest"), []);
    await assert.rejects(docker.getVolume(VOLUME).inspect(), /no such volume/i);
  });
});

// A short-lived container on the instances' network, as PowerLoom's own containers are: what it printed.
async function runOnNetwork(command: string[]): Promise<string> {
  const chunks: Buffer[] = [];
  const sink = new Writable({ write: (chunk: Buffer, _encoding, done) => { chunks.push(chunk); done(); } });

  await docker.run(config.image, command, sink, { Entrypoint: [], HostConfig: { NetworkMode: NETWORK, AutoRemove: true } });

  return Buffer.concat(chunks).toString("utf8");
}

// Whatever an earlier, interrupted run left of the throwaway server.
async function removeLeftovers(): Promise<void> {
  await docker.getContainer(CONTAINER).remove({ force: true, v: true }).catch(() => undefined);
  await docker.getVolume(VOLUME).remove({ force: true }).catch(() => undefined);
  await docker.getNetwork(NETWORK).remove().catch(() => undefined);
}
