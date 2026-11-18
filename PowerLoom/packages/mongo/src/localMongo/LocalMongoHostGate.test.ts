import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LocalMongoHostGate } from "./LocalMongoHostGate";

const CONTAINER = { name: "powerloom-mongo-shop-main", address: "172.18.0.5" };

describe("LocalMongoHostGate", () => {
  it("lets loopback through when this PC resolves it there", async () => {
    const gate = new LocalMongoHostGate(undefined, async () => ["127.0.0.1"]);

    assert.equal((await gate.check("mongodb://localhost:27018")).ok, true);
  });

  it("refuses localhost when this PC resolves it elsewhere", async () => {
    const gate = new LocalMongoHostGate(undefined, async () => ["10.0.0.9"]);
    const target = await gate.check("mongodb://localhost:27018");

    assert.equal(target.ok, false);
    assert.match(target.ok ? "" : target.message, /doesn't resolve to this PC's loopback/);
  });

  it("lets a provisioned container through only at exactly the address its record gives", async () => {
    const source = async () => [CONTAINER];

    assert.equal((await new LocalMongoHostGate(source, async () => ["172.18.0.5"]).check("mongodb://powerloom-mongo-shop-main:27017")).ok, true);
    assert.equal((await new LocalMongoHostGate(source, async () => ["172.18.0.6"]).check("mongodb://powerloom-mongo-shop-main:27017")).ok, false);
    assert.equal((await new LocalMongoHostGate(source, async () => { throw new Error("nxdomain"); }).check("mongodb://powerloom-mongo-shop-main:27017")).ok, false);
  });

  it("treats a record that can't be read as none: a container name is refused", async () => {
    const gate = new LocalMongoHostGate(async () => { throw new Error("down"); }, async () => ["172.18.0.5"]);

    assert.equal((await gate.check("mongodb://powerloom-mongo-shop-main:27017")).ok, false);
    assert.equal((await gate.check("mongodb://127.0.0.1:27017")).ok, true);
  });
});
