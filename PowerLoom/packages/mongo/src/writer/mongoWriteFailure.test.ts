import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MongoServerError } from "mongodb";
import { failureOf } from "./mongoWriteFailure";

function serverError(message: string, code: number): MongoServerError {
  return new MongoServerError({ message, code });
}

describe("failureOf", () => {
  it("explains that a standalone server can't run mongo_write, whichever way the server words it", () => {
    const answer = failureOf(serverError("Transaction numbers are only allowed on a replica set member or mongos", 20));

    assert.equal(answer.ok, false);
    assert.match(!answer.ok ? answer.message : "", /needs a server that is a replica set/);
    assert.match(!answer.ok ? answer.message : "", /one-node replica set/);
    assert.equal(!answer.ok && answer.denied, false);
  });

  it("separates the server's text from the sentence that follows it", () => {
    assert.equal(!failureOf(new Error("boom")).ok && (failureOf(new Error("boom")) as { message: string }).message, "boom. Nothing was changed.");
    assert.equal((failureOf(new Error("boom.")) as { message: string }).message, "boom. Nothing was changed.");
    assert.equal((failureOf(new Error("  what?  ")) as { message: string }).message, "what? Nothing was changed.");
  });

  it("marks a login the server turned down as denied", () => {
    assert.equal((failureOf(serverError("not authorized", 13)) as { denied: boolean }).denied, true);
    assert.equal((failureOf(serverError("Authentication failed", 18)) as { denied: boolean }).denied, true);
    assert.equal((failureOf(serverError("duplicate key", 11000)) as { denied: boolean }).denied, false);
  });
});
