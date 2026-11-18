import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { databaseOf, localMongoTargetOf, serverOf } from "./localMongoTarget";

const CONTAINER = { name: "powerloom-mongo-shop-main", address: "172.18.0.5" };

function hostOf(connectionString: string, provisioned = [CONTAINER]): string | null {
  const target = localMongoTargetOf(connectionString, provisioned);

  return target.ok ? target.host : null;
}

describe("localMongoTargetOf", () => {
  it("accepts the loopback addresses, with or without a port, and the provisioned container's name", () => {
    assert.equal(hostOf("mongodb://localhost"), "localhost");
    assert.equal(hostOf("mongodb://127.0.0.1:27018/app"), "127.0.0.1");
    assert.equal(hostOf("mongodb://[::1]:27017/"), "::1");
    assert.equal(hostOf("mongodb://LOCALHOST:27017"), "localhost");
    assert.equal(hostOf("mongodb://powerloom:secret@powerloom-mongo-shop-main:27017/?authSource=admin"), "powerloom-mongo-shop-main");
  });

  it("refuses a remote host, a container the record does not list and an IP in the record", () => {
    assert.equal(hostOf("mongodb://db.example.com:27017"), null);
    assert.equal(hostOf("mongodb://10.0.0.5:27017"), null);
    assert.equal(hostOf("mongodb://powerloom-mongo-other-main:27017"), null);
    assert.equal(hostOf("mongodb://172.18.0.5:27017"), null);
    assert.equal(hostOf("mongodb://host.docker.internal:27017"), null);
  });

  it("reads the host the way the driver does: userinfo and path tricks do not change it", () => {
    assert.equal(hostOf("mongodb://localhost@evil.example.com:27017"), null);
    assert.equal(hostOf("mongodb://localhost:27017@evil.example.com/"), null);
    assert.equal(hostOf("mongodb://user:p%40ss@evil.example.com/localhost"), null);
    assert.equal(hostOf("mongodb://evil.example.com/?host=localhost"), null);
  });

  it("refuses a seed list, mongodb+srv and a unix socket, even when one member is local", () => {
    assert.equal(hostOf("mongodb://localhost:27017,evil.example.com:27017/?replicaSet=rs0"), null);
    assert.equal(hostOf("mongodb://localhost:27017,127.0.0.1:27018"), null);
    assert.equal(hostOf("mongodb+srv://cluster.example.com/app"), null);
    assert.equal(hostOf("mongodb://%2Ftmp%2Fmongodb-27017.sock"), null);
  });

  it("refuses text that is not a connection string", () => {
    assert.equal(hostOf(""), null);
    assert.equal(hostOf("localhost:27017"), null);
    assert.equal(hostOf("Server=localhost;Database=x"), null);
    assert.equal(hostOf("http://localhost"), null);
  });

  it("holds the driver to the one server, replacing what the string said, and keeps the login and options", () => {
    const direct = localMongoTargetOf("mongodb://powerloom:p%40ss%2Fx@localhost:27018/app?authSource=admin&directConnection=false&replicaSet=rs0");

    assert.equal(direct.ok, true);

    const connectionString = direct.ok ? direct.connectionString : "";
    const url = new URL(connectionString);

    assert.equal(url.searchParams.get("directConnection"), "true");
    assert.equal(url.searchParams.get("authSource"), "admin");
    assert.equal(url.searchParams.getAll("directConnection").length, 1);
    assert.equal(decodeURIComponent(url.password), "p@ss/x");
    assert.equal(url.hostname, "localhost");
  });

  it("gives the message that names the host it refused, never the whole string", () => {
    const target = localMongoTargetOf("mongodb://user:topsecret@db.example.com:27017/app");

    assert.equal(target.ok, false);
    assert.match(target.ok ? "" : target.message, /"db\.example\.com" isn't one/);
    assert.equal((target.ok ? "" : target.message).includes("topsecret"), false);
  });
});

describe("what a page shows of a string", () => {
  it("is the server and the database, without the login", () => {
    assert.equal(serverOf("mongodb://user:pw@localhost:27018/app"), "localhost:27018");
    assert.equal(databaseOf("mongodb://user:pw@localhost:27018/app?authSource=admin"), "app");
    assert.equal(databaseOf("mongodb://localhost"), "");
    assert.equal(serverOf("mongodb://a,b"), null);
    assert.equal(serverOf("junk"), null);
  });
});
