import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequest } from "./BadRequest";
import { commandRequest, openRequest, readFileRequest } from "./requestBodies";

test("an open takes the vault's image name and package cache, and none when they aren't sent", () => {
  const sent = openRequest({ owner: "powerloom-run-7", ttlMinutes: 30, image: "java", packageCache: "vault-a" });
  const bare = openRequest({ owner: "powerloom-run-7", ttlMinutes: 30 });

  assert.deepEqual(sent, { owner: "powerloom-run-7", ttlMinutes: 30, image: "java", packageCache: "vault-a" });
  assert.equal(bare.image, undefined);
  assert.equal(bare.packageCache, undefined);
});

test("an open takes the run's worktree field by field", () => {
  const worktree = { path: "/repo-cache/.worktrees/a/b/c", runRepo: "/repo-cache/.runs/a/b/r1", objectsDir: "/repo-cache/a/b/.git/objects" };

  assert.deepEqual(openRequest({ owner: "o", ttlMinutes: 5, worktree }).worktree, worktree);
  assert.equal("worktree" in openRequest({ owner: "o", ttlMinutes: 5 }), false);
  assert.throws(() => openRequest({ owner: "o", ttlMinutes: 5, worktree: { path: "/x" } }), /runRepo must be a non-empty string/);
  assert.throws(() => openRequest({ owner: "o", ttlMinutes: 5, worktree: "x" }), /worktree must be an object/);
});

test("an open without an owner is a bad request", () => {
  assert.throws(() => openRequest({ ttlMinutes: 30 }), BadRequest);
});

test("a read takes a path and, when sent, a positive whole offset and limit", () => {
  assert.deepEqual(readFileRequest({ path: "a.txt" }), { path: "a.txt" });
  assert.deepEqual(readFileRequest({ path: "a.txt", offset: 3, limit: 10 }), { path: "a.txt", offset: 3, limit: 10 });
  assert.throws(() => readFileRequest({ path: "a.txt", offset: 0 }), BadRequest);
  assert.throws(() => readFileRequest({ path: "a.txt", limit: 1.5 }), /limit must be a positive integer/);
  assert.throws(() => readFileRequest({ path: "" }), BadRequest);
});

test("a command is plain (no login profile) only when the request says so with true", () => {
  const base = { command: "git status", timeoutMs: 1000 };

  assert.equal(commandRequest({ ...base, plain: true }).plain, true);
  assert.equal("plain" in commandRequest(base), false);
  assert.equal("plain" in commandRequest({ ...base, plain: "true" }), false);
  assert.equal("plain" in commandRequest({ ...base, plain: 1 }), false);
});
