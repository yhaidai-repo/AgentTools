import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import type { TtyProcess } from "../models/TtyProcess";
import { SessionRegistry } from "../sessions/SessionRegistry";
import { CommandRunner } from "./CommandRunner";
import type { ContainerExec } from "./ContainerExec";
import type { DiskWatch } from "./DiskWatch";

function runnerOver(startTty: () => Promise<TtyProcess>, maxSessions: number): CommandRunner {
  const disk = { checkNow: async () => ({ ok: true, value: null }), check: async () => ({ ok: true, value: null }) };

  return new CommandRunner({ startTty } as unknown as ContainerExec, disk as unknown as DiskWatch, new SessionRegistry(maxSessions), 60_000, undefined, null, async () => undefined, 3_600_000);
}

const request = { command: "sleep 100", yieldMs: 0, maxChars: 100 };

test("starts that overlap while their terminals open can't exceed the session limit", async () => {
  const opening: ((process: TtyProcess) => void)[] = [];
  const runner = runnerOver(() => new Promise<TtyProcess>((resolve) => opening.push(resolve)), 1);
  const first = runner.startSession(request);
  const second = runner.startSession(request);

  const refused = await second;

  opening[0]({ stream: new PassThrough(), exitCode: async () => 0 });
  await first;

  assert.equal(refused.ok, false);
  assert.equal(opening.length, 1);
});

test("a terminal that fails to open gives its slot back", async () => {
  let failing = true;
  const runner = runnerOver(async () => {
    if (failing) {
      throw new Error("docker is down");
    }

    return { stream: new PassThrough(), exitCode: async () => 0 };
  }, 1);

  await assert.rejects(runner.startSession(request), /docker is down/);

  failing = false;

  assert.equal((await runner.startSession(request)).ok, true);
});
