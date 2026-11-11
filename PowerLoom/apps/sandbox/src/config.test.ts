import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hostPortRange } from "./config";

describe("hostPortRange", () => {
  it("is 14330 to 14429 unless the environment says otherwise", () => {
    assert.deepEqual(hostPortRange({}), { hostPortFirst: 14330, hostPortLast: 14429 });
    assert.deepEqual(hostPortRange({ SQL_LOCAL_PORT_FIRST: "20000", SQL_LOCAL_PORT_LAST: "20009" }), { hostPortFirst: 20000, hostPortLast: 20009 });
  });

  it("takes a range of one port", () => {
    assert.deepEqual(hostPortRange({ SQL_LOCAL_PORT_FIRST: "15000", SQL_LOCAL_PORT_LAST: "15000" }), { hostPortFirst: 15000, hostPortLast: 15000 });
  });

  it("stops the service for a first port after the last", () => {
    assert.throws(() => hostPortRange({ SQL_LOCAL_PORT_FIRST: "15000", SQL_LOCAL_PORT_LAST: "14999" }), /SQL_LOCAL_PORT_FIRST \(15000\) and SQL_LOCAL_PORT_LAST \(14999\) must be whole numbers from 1024 to 65535/);
  });

  it("stops the service for a port below 1024 or above 65535, or one that is not a whole number", () => {
    assert.throws(() => hostPortRange({ SQL_LOCAL_PORT_FIRST: "80" }));
    assert.throws(() => hostPortRange({ SQL_LOCAL_PORT_LAST: "70000" }));
    assert.throws(() => hostPortRange({ SQL_LOCAL_PORT_FIRST: "abc" }));
    assert.throws(() => hostPortRange({ SQL_LOCAL_PORT_FIRST: "14330.5" }));
  });
});
