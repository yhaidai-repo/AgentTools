import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { checkedManifest } from "./checkedManifest";
import { builtIns } from "./testing/builtIns";
import { echoManifest } from "./testing/echoAction";
import type { VaultFixture } from "./testing/models/VaultFixture";
import { vaultFixture } from "./testing/vaultFixture";

const REQUIRED = Object.keys(echoManifest("echo"));

const BAD_FIELDS: [string, unknown][] = [
  ["name", "Echo"],
  ["name", "echo_pbi"],
  ["name", "a".repeat(42)],
  ["version", ""],
  ["version", 2],
  ["description", "   "],
  ["entry", "main.js"],
  ["effect", "writes"],
  ["needsPersonYes", "no"],
  ["reads", "pbi.read"],
  ["writes", [""]],
  ["hosts", [7]],
  ["secrets", {}],
  ["timeoutSeconds", 0],
  ["timeoutSeconds", 121],
  ["timeoutSeconds", "30"],
  ["description", "d".repeat(2001)],
  ["reads", Array(21).fill("pbi.read")],
  ["writes", Array(21).fill("pbi.update")],
  ["hosts", Array(21).fill("example.com")],
  ["secrets", Array.from({ length: 21 }, (_, index) => `key-${index}`)],
  ["secrets", ["key", "key"]],
  ["secrets", [" key"]],
  ["secrets", ["api\nkey"]],
  ["secrets", ["${key}"]],
  ["secrets", ["k".repeat(101)]],
];

// These manifests are refused before anything is built, so they need no Deno.
describe("a manifest the loader refuses", () => {
  let fixture: VaultFixture;

  beforeEach(async () => {
    fixture = await vaultFixture();
  });
  afterEach(() => fixture.remove());

  async function errorOf(manifest: Record<string, unknown>): Promise<string> {
    await fixture.add("echo", { manifest });

    const { actions, errors } = await fixture.load();

    assert.deepEqual(actions, []);
    assert.deepEqual(errors.map((error) => error.name), ["echo"]);

    return errors[0].error;
  }

  for (const field of REQUIRED) {
    it(`misses "${field}"`, async () => {
      assert.match(await errorOf({ [field]: undefined }), new RegExp(`action\\.json: "${field}": `));
    });
  }

  for (const [field, value] of BAD_FIELDS) {
    it(`has ${JSON.stringify(value).slice(0, 60)} as "${field}"`, async () => {
      assert.match(await errorOf({ [field]: value }), new RegExp(`action\\.json: "${field}(\\.0)?": `));
    });
  }

  it("says why a name may only be that long", async () => {
    assert.match(await errorOf({ name: "a".repeat(42) }), /at most 41 characters: its tool is custom_<name>, and with the prefix a chat adds \(mcp__powerloom__\) a tool name may have 64/);
  });

  it("has a field of its own", async () => {
    assert.match(await errorOf({ host: ["example.com"] }), /Unrecognized key: "host"/);
  });

  it("isn't JSON", async () => {
    await fixture.add("echo", { files: { "action.json": "{ name: echo }" } });

    const { errors } = await fixture.load();

    assert.deepEqual(errors, [{ name: "echo", error: "action.json isn't valid JSON." }]);
  });

  it("names another folder", async () => {
    assert.match(await errorOf({ name: "other" }), /"name" is "other", but the folder is "echo"/);
  });

  it("takes a built-in action's name", async () => {
    await fixture.add("pbi.read", { manifest: { reads: [] } });

    const { errors } = await fixture.load();

    assert.deepEqual(errors, [{ name: "pbi.read", error: `"pbi.read" is already the name of a built-in action.` }]);
  });

  it("reads what writes", async () => {
    assert.equal(await errorOf({ reads: ["pbi.update"] }), `"reads" lists "pbi.update", a write action: it belongs under "writes".`);
  });

  it("reads what destroys", async () => {
    assert.equal(await errorOf({ reads: ["pbi.delete"] }), `"reads" lists "pbi.delete", a destructive action: it belongs under "writes".`);
  });

  it("writes what reads", async () => {
    const error = await errorOf({ effect: "write", writes: ["pbi.read"] });

    assert.equal(error, `"writes" lists "pbi.read", a read action: it belongs under "reads".`);
  });

  for (const write of ["pbi.update", "pbi.delete"]) {
    it(`says it only reads, yet writes "${write}"`, async () => {
      assert.match(await errorOf({ writes: [write] }), /^"effect" is "read", but "writes" lists actions/);
    });
  }

  it("says it writes, yet destroys", async () => {
    const error = await errorOf({ effect: "write", writes: ["pbi.update", "pbi.delete"] });

    assert.equal(error, `"effect" is "write", but "writes" lists "pbi.delete", a destructive action: the effect must be "destructive".`);
  });

  it("lists actions that aren't there", async () => {
    const error = await errorOf({ reads: ["pbi.guess"], writes: ["constructor"] });

    assert.match(error, /"reads" lists "pbi\.guess", which isn't a built-in action/);
    assert.match(error, /"writes" lists "constructor", which isn't a built-in action/);
  });

  for (const [list, name, effect] of [["reads", "pbi.read", "read"], ["writes", "pbi.update", "write"]] as const) {
    it(`lists under "${list}" a built-in user actions may not call`, async () => {
      await fixture.add("echo", { manifest: { effect, reads: [], writes: [], [list]: [name] } });

      const { actions, errors } = await fixture.loader({}, builtIns({}, { [name]: "it is addressed by a PBI" })).load(fixture.vault);

      assert.deepEqual(actions, []);
      assert.deepEqual(errors, [{ name: "echo", error: `"${name}" isn't callable from user actions: it is addressed by a PBI.` }]);
    });
  }

  for (const host of ["localhost", "web:3000", "host.docker.internal", "127.0.0.1", "192.168.1.5", "*.example.com", "example.com,evil.com"]) {
    it(`declares the host "${host}"`, async () => {
      assert.match(await errorOf({ hosts: [host] }), /internal host|isn't a host name/);
    });
  }

  for (const entry of ["missing.ts", "../echo/main.ts", "/etc/main.ts"]) {
    it(`has the entry "${entry}"`, async () => {
      assert.match(await errorOf({ entry }), /isn't a file of the action's folder/);
    });
  }
});

describe("a manifest the loader accepts", () => {
  const files = (manifest: Record<string, unknown>, prefix = "") => [
    { path: "action.json", content: Buffer.from(prefix + JSON.stringify(manifest)) },
    { path: "main.ts", content: Buffer.from("") },
  ];

  it("may declare writes and outside hosts", () => {
    const manifest = { ...echoManifest("echo"), effect: "destructive", writes: ["pbi.update", "pbi.delete"], hosts: ["api.example.com:443"] };

    assert.deepEqual(checkedManifest(files(manifest), "echo", builtIns()), { ok: true, value: manifest });
  });

  for (const [effect, writes] of [["write", ["pbi.update"]], ["destructive", ["pbi.update"]], ["write", []], ["destructive", []]] as const) {
    it(`may call itself "${effect}" with the writes ${JSON.stringify(writes)}`, () => {
      assert.ok(checkedManifest(files({ ...echoManifest("echo"), effect, writes }), "echo", builtIns()).ok);
    });
  }

  it("may fill its limits and name secrets with spaces", () => {
    const secrets = ["app dev-password", ...Array.from({ length: 19 }, (_, index) => `patients-key.${index}`)];
    const manifest = { ...echoManifest("echo"), description: "d".repeat(2000), secrets };

    assert.deepEqual(checkedManifest(files(manifest), "echo", builtIns()), { ok: true, value: manifest });
  });

  it("may start with a byte order mark and write the entry with ./", () => {
    const manifest = { ...echoManifest("echo"), entry: "./main.ts" };

    const checked = checkedManifest(files(manifest, "﻿"), "echo", builtIns());

    assert.ok(checked.ok);
    assert.equal(checked.value.entry, "main.ts");
  });
});
