import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { Outcome } from "@powerloom/action-sdk/protocol";
import { ActionProcess } from "./ActionProcess";
import { scriptProblem } from "./scriptProblem";
import { actionFixture, CALLER, emptyHost, nothingDeclared } from "./testing/actionFixture";
import { NEEDS_DENO } from "./testing/denoVersion";
import type { ActionFixture } from "./testing/models/ActionFixture";

const CALL = { input: {}, context: CALLER };

describe("a script that can't be started", () => {
  const script = { bundlePath: "unused.js", declares: nothingDeclared(), timeoutSeconds: 5 };

  const refusedHosts = [
    { host: "a.com,b.com", reason: /isn't a host name/ },
    { host: "devhub:7077", reason: /is an internal host/ },
    { host: "127.0.0.1:8080", reason: /is an internal host/ },
  ];

  for (const { host, reason } of refusedHosts) {
    it(`is refused for the host "${host}"`, async () => {
      const declares = { ...nothingDeclared(), hosts: ["example.com", host] };

      const run = await new ActionProcess(emptyHost()).run({ ...script, declares }, CALL);

      assert.match(run.outcome.ok ? "" : run.outcome.error, reason);
    });
  }

  it("is refused without a positive timeout", () => {
    assert.match(scriptProblem({ ...script, timeoutSeconds: 0 }) ?? "", /more than 0/);
  });

  it("is refused when a declared secret has no value", async () => {
    const run = await new ActionProcess(emptyHost()).run({ ...script, declares: { ...nothingDeclared(), secrets: ["gone"] } }, CALL);

    assert.deepEqual(run.outcome, { ok: false, error: 'Secret "gone": There is no secret "gone".' });
  });

  // Node stands for Deno here: it starts, and the call is what must not reach it.
  async function startedWith(bundlePath: (root: string) => Promise<string>, onStarted: () => Promise<Outcome<void>>) {
    const fixture = await actionFixture();
    const actions = new ActionProcess(emptyHost(), { denoPath: process.execPath, tempRoot: join(fixture.root, "temp") });

    try {
      const run = await actions.run({ ...script, bundlePath: await bundlePath(fixture.root) }, CALL, { onStarted });

      return { error: run.outcome.ok ? "" : run.outcome.error, leftBehind: await fixture.leftBehind() };
    } finally {
      await fixture.remove();
    }
  }

  async function writtenBundle(root: string): Promise<string> {
    const path = join(root, "bundle.js");

    await writeFile(path, "");

    return path;
  }

  it("isn't taken as started when its built script is gone", async () => {
    const asked: string[] = [];

    const run = await startedWith(async (root) => join(root, "gone.js"), async () => (asked.push("started"), { ok: true, value: undefined }));

    assert.match(run.error, /built script is gone/);
    assert.deepEqual([asked, run.leftBehind], [[], []]);
  });

  it("ends without the call when the caller refuses at its start", async () => {
    const run = await startedWith(writtenBundle, async () => ({ ok: false, error: "Not this call." }));

    assert.deepEqual(run, { error: "Not this call.", leftBehind: [] });
  });

  it("fails when Deno isn't there", async () => {
    const fixture = await actionFixture();
    const actions = new ActionProcess(emptyHost(), { denoPath: join(fixture.root, "no-deno"), tempRoot: join(fixture.root, "temp") });

    await assert.rejects(actions.run(script, CALL), { code: "ENOENT" });
    assert.deepEqual(await fixture.leftBehind(), []);
    await fixture.remove();
  });
});

describe("a finished call", { skip: NEEDS_DENO }, () => {
  let fixture: ActionFixture;

  before(async () => {
    fixture = await actionFixture();
  });
  after(() => fixture.remove());

  const exits = [
    { title: "a result", body: `succeed(1); setInterval(() => {}, 1000);`, error: null },
    { title: "a crash", body: `throw new Error("crashed");`, error: /ended without a result/ },
    { title: "an exit without a result", body: `Deno.exit(0);`, error: /ended without a result/ },
    { title: "a timeout", body: `await new Promise((resolve) => setTimeout(resolve, 60000));`, error: /within 2 seconds/ },
    { title: "too much output", body: `console.log("x".repeat(2000000)); await receive();`, error: /more than/ },
    { title: "an unreadable message", body: `done("text"); await receive();`, error: /can't read/ },
  ];

  for (const exit of exits) {
    it(`leaves no process or folder after ${exit.title}`, async () => {
      const run = await fixture.run(`console.log(Deno.pid);\n${exit.body}`, { timeoutSeconds: 2 });

      assert.match(run.outcome.ok ? "" : run.outcome.error, exit.error ?? /^$/);
      assert.throws(() => process.kill(Number(run.log.split("\n")[0]), 0), { code: "ESRCH" });
      assert.deepEqual(await fixture.leftBehind(), []);
    });
  }

  it("gives the script the caller's context", async () => {
    const run = await fixture.run(`succeed(call.context);`);

    assert.deepEqual(run.outcome, { ok: true, value: CALLER });
  });
});
