import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import type { SandboxConfig } from "../models/SandboxConfig";
import { PackageRestore } from "./PackageRestore";
import { RESTORE_CANCELLED, RestoreQueue } from "./RestoreQueue";
import { FakeExecDocker } from "./testing/FakeExecDocker";

const config = { cpus: 1, memoryMb: 512, pidsLimit: 64, tmpMb: 64, runtime: null, egressNetwork: "egress", ownerPrefix: "", composeProject: null, proxyUrl: "http://egress:3128", proxySecret: null, restoreTimeoutMs: 60_000 } as SandboxConfig;
const sandbox = { id: "box1", owner: "powerloom-run-1", expiresAt: "2099-01-01T00:00:00.000Z", workspace: "/workspace", image: "powerloom-sandbox", toolchains: "" };
const options = { credentials: [], hosts: [], additions: [] };

// A Docker whose restore containers' copy of the repo never ends until its container is removed: a restore that is running.
function restoringDocker(): { fake: FakeExecDocker; hanging: PassThrough[] } {
  const fake = new FakeExecDocker();
  const hanging: PassThrough[] = [];

  fake.answer = (argv) => {
    if (argv[0] !== "sh") {
      return { stdout: "", exitCode: 1 };
    }

    const stream = new PassThrough();

    hanging.push(stream);

    return { stream, exitCode: 0 };
  };
  fake.onContainerRemoved = () => hanging.forEach((stream) => stream.destroy());

  return { fake, hanging };
}

function restoring(fake: FakeExecDocker, queue = new RestoreQueue()): PackageRestore {
  return new PackageRestore(fake.docker, config, queue, "packages");
}

const request = { repo: "app", target: "App.sln" };
const tick = () => new Promise((resolve) => setImmediate(resolve));

describe("aborting a restore", () => {
  it("removes the container of a running restore once, and answers a refusal at once", async () => {
    const { fake } = restoringDocker();
    const abort = new AbortController();
    const running = restoring(fake).restore(sandbox, request, new PassThrough(), options, abort.signal);

    await tick();
    await tick();

    assert.equal(fake.created.length, 1);
    assert.deepEqual(fake.removedContainers, []);

    abort.abort();

    assert.deepEqual(await running, { ok: false, reason: RESTORE_CANCELLED });

    await tick();
    await tick();

    assert.deepEqual(fake.removedContainers, ["container-1"]);
  });

  it("never starts a restore that is still queued when its signal aborts", async () => {
    const { fake } = restoringDocker();
    const queue = new RestoreQueue();
    const first = new AbortController();
    const second = new AbortController();
    const running = restoring(fake, queue).restore(sandbox, request, new PassThrough(), options, first.signal);
    const queued = restoring(fake, queue).restore(sandbox, request, new PassThrough(), options, second.signal);

    await tick();
    await tick();
    second.abort();

    assert.deepEqual(await queued, { ok: false, reason: RESTORE_CANCELLED });
    assert.equal(fake.created.length, 1);

    first.abort();
    await running;
    await tick();
    await tick();

    assert.equal(fake.created.length, 1);
    assert.deepEqual(fake.removedContainers, ["container-1"]);
  });

  it("starts the next restore of the cache after an aborted one has wound down", async () => {
    const { fake } = restoringDocker();
    const queue = new RestoreQueue();
    const first = new AbortController();
    const running = restoring(fake, queue).restore(sandbox, request, new PassThrough(), options, first.signal);
    const afterwards = new AbortController();
    const next = restoring(fake, queue).restore(sandbox, request, new PassThrough(), options, afterwards.signal);

    await tick();
    await tick();
    first.abort();
    await running;
    await tick();
    await tick();
    await tick();

    assert.equal(fake.created.length, 2);

    afterwards.abort();

    assert.deepEqual(await next, { ok: false, reason: RESTORE_CANCELLED });
  });

  it("refuses a restore that is aborted before it is asked for, without a container", async () => {
    const { fake } = restoringDocker();
    const answer = await restoring(fake).restore(sandbox, request, new PassThrough(), options, AbortSignal.abort());

    assert.deepEqual(answer, { ok: false, reason: RESTORE_CANCELLED });
    assert.equal(fake.created.length, 0);
  });
});
