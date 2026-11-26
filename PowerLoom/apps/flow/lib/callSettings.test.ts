import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { permissionsOf } from "@powerloom/core/src/flowPermissions";
import { callSettingsOf, DEFAULT_MAX_CALLS, DEFAULT_WORKER_MODE, maxCallsInputOf, MOST_MAX_CALLS } from "./callSettings";

describe("callSettingsOf", () => {
  it("takes only the limits that are set", () => {
    assert.deepEqual(callSettingsOf({ maxCalls: 3, mode: undefined }), { maxCalls: 3 });
    assert.deepEqual(callSettingsOf(undefined), {});
  });

  it("leaves out an approval a connection was saved with, which the flow's mode replaced", () => {
    const earlier = { mode: "task" as const, approval: "ask" };

    assert.deepEqual(callSettingsOf(earlier), { mode: "task" });
  });
});

describe("maxCallsInputOf", () => {
  it("keeps a whole number from 1 and takes a blank field as the default", () => {
    assert.deepEqual(maxCallsInputOf("12"), { maxCalls: 12, invalid: false });
    assert.deepEqual(maxCallsInputOf(String(MOST_MAX_CALLS)), { maxCalls: MOST_MAX_CALLS, invalid: false });
    assert.deepEqual(maxCallsInputOf("  "), { maxCalls: undefined, invalid: false });
  });

  it("marks 0, a negative, a fraction and a number past the API's as invalid", () => {
    for (const text of ["0", "-1", "1.5", String(MOST_MAX_CALLS + 1), "x"]) {
      assert.deepEqual(maxCallsInputOf(text), { maxCalls: undefined, invalid: true }, text);
    }
  });
});

describe("the defaults the panel shows", () => {
  it("are the ones core gives a connection that sets nothing", () => {
    const at = { x: 0, y: 0 };
    const [permission] = permissionsOf({ kind: "orchestrated", nodes: [{ id: "a", type: "agent", agent: "a", kind: "a", title: "a", position: at, entry: true }, { id: "b", type: "agent", agent: "b", kind: "b", title: "b", position: at }], edges: [{ id: "e", from: "a", to: "b", kind: "optional" }] }, "a");

    assert.deepEqual([permission.maxCalls, permission.mode], [DEFAULT_MAX_CALLS, DEFAULT_WORKER_MODE]);
  });
});
