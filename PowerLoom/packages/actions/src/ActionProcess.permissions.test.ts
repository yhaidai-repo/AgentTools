import assert from "node:assert/strict";
import { access, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, describe, it } from "node:test";
import { actionFixture } from "./testing/actionFixture";
import { declaringServer } from "./testing/declaringServer";
import { NEEDS_DENO } from "./testing/denoVersion";
import { localServer } from "./testing/localServer";
import type { ActionFixture } from "./testing/models/ActionFixture";

const FETCH = "succeed(await attempt(async () => (await fetch(call.input.url)).text()));";

describe("what a script may reach", { skip: NEEDS_DENO }, () => {
  let fixture: ActionFixture;

  before(async () => {
    fixture = await actionFixture();
  });
  after(() => fixture.remove());

  it("reaches a declared host", async () => {
    const server = await localServer();

    const run = await fixture.run(FETCH, declaringServer(server.host, { url: `http://${server.host}/data` }));

    server.close();
    assert.deepEqual(run.outcome, { ok: true, value: "reached" });
    assert.deepEqual(server.requests, ["/data"]);
  });

  it("refuses every host when none is declared", async () => {
    const server = await localServer();

    const run = await fixture.run(FETCH, { input: { url: `http://${server.host}/data` } });

    server.close();
    assertRefused(run.outcome, /NotCapable/);
    assert.deepEqual(server.requests, []);
  });

  it("refuses an undeclared host", async () => {
    const declared = await localServer();
    const other = await localServer();

    const run = await fixture.run(FETCH, declaringServer(declared.host, { url: `http://${other.host}/data` }));

    declared.close();
    other.close();
    assertRefused(run.outcome, /NotCapable/);
    assert.deepEqual(other.requests, []);
  });

  it("refuses a declared host's redirect to an undeclared one", async () => {
    const other = await localServer();
    const declared = await localServer((_, response) => response.writeHead(302, { location: `http://${other.host}/moved` }).end());

    const run = await fixture.run(FETCH, declaringServer(declared.host, { url: `http://${declared.host}/data` }));

    declared.close();
    other.close();
    assertRefused(run.outcome, /NotCapable/);
    assert.deepEqual(other.requests, []);
  });

  it("refuses files, environment, subprocesses and system facts", async () => {
    const target = join(fixture.root, "written.txt");
    const body = `succeed([
      await attempt(() => Deno.readTextFile(call.input.path)),
      await attempt(() => Deno.writeTextFile(call.input.path, "x")),
      await attempt(() => Deno.env.get("PATH")),
      await attempt(() => new Deno.Command(call.input.program).output()),
      await attempt(() => Deno.hostname()),
    ]);`;

    const run = await fixture.run(body, { input: { path: target, program: process.execPath } });

    assert.ok(run.outcome.ok);
    assert.deepEqual((run.outcome.value as string[]).map((answer) => answer.split(":")[0]), Array(5).fill("NotCapable"));
    await assert.rejects(access(target));
  });

  it("refuses an import from a server, even from a declared host", async () => {
    const server = await localServer((_, response) => response.writeHead(200, { "content-type": "text/javascript" }).end("export default 1;"));

    const run = await fixture.run(`import "http://${server.host}/mod.js";\nsucceed(1);`, declaringServer(server.host));

    server.close();
    assert.equal(run.outcome.ok, false);
    assert.deepEqual(server.requests, []);
  });

  it("refuses an npm import", async () => {
    const run = await fixture.run(`import "npm:left-pad@1.3.0";\nsucceed(1);`);

    assert.equal(run.outcome.ok, false);
    assert.match(run.stderr, /npm/i);
  });

  // The permission flags don't cover module loading, so the loader (piece A4) has to refuse a bundle that still imports.
  it("expected gap: a static import reads a local file despite --deny-read", async () => {
    const outside = join(fixture.root, "outside.json");

    await writeFile(outside, JSON.stringify({ token: "read from outside" }));

    const run = await fixture.run(`import outside from "${pathToFileURL(outside)}" with { type: "json" };\nsucceed(outside.token);`);

    assert.deepEqual(run.outcome, { ok: true, value: "read from outside" });
  });
});

function assertRefused(outcome: { ok: boolean; value?: unknown }, reason: RegExp): void {
  assert.equal(outcome.ok, true);
  assert.match(String(outcome.value), reason);
}
