import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { answerOrNone, cachedProvisionedHosts, noProvisionedHosts } from "./provisionedSqlHosts";

describe("noProvisionedHosts", () => {
  it("lists no container", async () => {
    assert.deepEqual(await noProvisionedHosts(), []);
  });
});

describe("answerOrNone", () => {
  it("is the record's answer, or none when the record fails", async () => {
    assert.deepEqual(await answerOrNone(async () => [{ name: "powerloom-sql-a", address: "172.18.0.2" }]), [{ name: "powerloom-sql-a", address: "172.18.0.2" }]);
    assert.deepEqual(await answerOrNone(async () => { throw new Error("down"); }), []);
  });
});

describe("cachedProvisionedHosts", () => {
  it("asks the record once for a burst of checks and again after the window", async () => {
    let clock = 0;
    let asked = 0;
    const hosts = cachedProvisionedHosts(async () => (asked++, [{ name: "powerloom-sql-a", address: "172.18.0.2" }]), 10_000, () => clock);

    await hosts();
    clock = 9_999;
    await hosts();
    clock = 10_000;
    await hosts();

    assert.equal(asked, 2);
  });

  it("answers none, for the window, when the record fails", async () => {
    let clock = 0;
    let asked = 0;
    const hosts = cachedProvisionedHosts(async () => { asked++; throw new Error("down"); }, 10_000, () => clock);

    assert.deepEqual(await hosts(), []);
    clock = 5_000;
    assert.deepEqual(await hosts(), []);
    assert.equal(asked, 1);
  });
});
