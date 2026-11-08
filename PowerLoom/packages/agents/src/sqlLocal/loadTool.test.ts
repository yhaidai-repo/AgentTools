import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { SandboxClient } from "@powerloom/sandbox";
import type { AgentDeps } from "../models/AgentDeps";
import { kit, ok, toolNamed } from "./sqlLocalTestKit";

const FOLDER = ".sql-snapshots/shop/20261108T101500Z";
const SCRIPTS: Record<string, string> = { "01-schema-pre.sql": "CREATE TABLE t (id int);", "02-data/001-dbo.t.sql": "INSERT t VALUES (1);", "03-schema-post.sql": "CREATE INDEX i ON t(id);" };

function sha(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function snapshotFiles(): Record<string, string> {
  const files: Record<string, string> = { [`${FOLDER}/snapshot.json`]: JSON.stringify({ name: "shop", files: Object.entries(SCRIPTS).map(([path, content]) => ({ path, sha256: sha(content) })) }) };

  for (const [path, content] of Object.entries(SCRIPTS)) {
    files[`${FOLDER}/${path}`] = content;
  }

  files[".sql-snapshots/shop/latest.json"] = JSON.stringify({ folder: FOLDER, createdAt: "2026-11-08T10:15:00Z", schemaFingerprint: {} });

  return files;
}

const loaded = { database: "Shop", tables: [{ table: "dbo.t", expected: 1, loaded: 1 }], mismatches: [], errors: [], warnings: [], templateBackupId: "tpl1" };

function tarPaths(tar: Buffer): string[] {
  const paths: string[] = [];
  let offset = 0;

  while (offset + 512 <= tar.length && tar[offset] !== 0) {
    const size = parseInt(tar.subarray(offset + 124, offset + 135).toString("latin1"), 8);

    paths.push(tar.subarray(offset, offset + 100).toString("utf8").replace(/\0.*$/, ""));
    offset += 512 + Math.ceil(size / 512) * 512;
  }

  return paths;
}

describe("sql_local_load", () => {
  it("resolves a manifest name to its newest export and sends the folder as a tar to the service", async () => {
    const { tools, calls } = kit({ files: snapshotFiles(), answers: { loadSql: ok(loaded) } });

    const result = await toolNamed(tools, "sql_local_load").handler({ name: "dev", database: "Shop", snapshot: "shop" });

    assert.equal(calls[0].method, "loadSql");
    assert.deepEqual(calls[0].args.slice(0, 3), ["work", "dev", "Shop"]);
    assert.deepEqual(tarPaths(Buffer.from(calls[0].args[3] as Uint8Array)), ["02-data/", "snapshot.json", "01-schema-pre.sql", "02-data/001-dbo.t.sql", "03-schema-post.sql"]);
    assert.equal(result.isError, false);
    assert.match(result.text, new RegExp(`Loaded ${FOLDER} into Shop: 1 tables, 1 rows. Template backup: tpl1`));
  });

  it("loads an export folder given by its path", async () => {
    const { tools, calls } = kit({ files: snapshotFiles(), answers: { loadSql: ok(loaded) } });

    await toolNamed(tools, "sql_local_load").handler({ name: "dev", database: "Shop", snapshot: FOLDER });

    assert.equal(calls.length, 1);
  });

  it("tells what is wrong with the snapshot and sends nothing", async () => {
    const files = snapshotFiles();

    files[`${FOLDER}/01-schema-pre.sql`] = "DROP TABLE t;";

    const { tools, calls } = kit({ files, answers: { loadSql: ok(loaded) } });

    const result = await toolNamed(tools, "sql_local_load").handler({ name: "dev", database: "Shop", snapshot: "shop" });

    assert.equal(result.isError, true);
    assert.match(result.text, /does not match the checksum/);
    assert.deepEqual(calls, []);
  });

  it("refuses a folder outside .sql-snapshots", async () => {
    const { tools, calls } = kit({ files: snapshotFiles() });

    const result = await toolNamed(tools, "sql_local_load").handler({ name: "dev", database: "Shop", snapshot: "notes/private/export" });

    assert.equal(result.isError, true);
    assert.deepEqual(calls, []);
  });

  it("says when the run cannot read the vault", async () => {
    const { tools } = kit({ deps: { docsVault: null } });

    const result = await toolNamed(tools, "sql_local_load").handler({ name: "dev", database: "Shop", snapshot: "shop" });

    assert.equal(result.isError, true);
    assert.match(result.text, /no access to the vault's files/);
  });

  it("reports the tables whose loaded rows differ from the snapshot's, and the warnings", async () => {
    const answer = { ...loaded, tables: [{ table: "dbo.a", expected: 10, loaded: 10 }, { table: "dbo.b", expected: 5, loaded: 3 }], warnings: ["03-schema-post: view v1 skipped"] };
    const { tools, entries } = kit({ files: snapshotFiles(), answers: { loadSql: ok(answer) } });

    const result = await toolNamed(tools, "sql_local_load").handler({ name: "dev", database: "Shop", snapshot: "shop" });

    assert.match(result.text, /Row counts that differ from the snapshot \(1\):\n- dbo\.b: the snapshot has 5 rows, 3 were loaded/);
    assert.match(result.text, /Warnings \(1\):\n- 03-schema-post: view v1 skipped/);
    assert.equal(entries[0].rows, 13);
  });

  it("answers a load that stopped on errors as an error, with no template", async () => {
    const answer = { ...loaded, errors: ["01-schema-pre.sql: Incorrect syntax near 'x'."], templateBackupId: null };
    const { tools, entries } = kit({ files: snapshotFiles(), answers: { loadSql: ok(answer) } });

    const result = await toolNamed(tools, "sql_local_load").handler({ name: "dev", database: "Shop", snapshot: "shop" });

    assert.equal(result.isError, true);
    assert.match(result.text, /stopped on errors/);
    assert.match(result.text, /Errors \(1\):\n- 01-schema-pre\.sql: Incorrect syntax/);
    assert.equal(entries[0].outcome, "failed");
    assert.equal(entries[0].request, "load shop into Shop");
  });
});

describe("sql_local_load through the real client", () => {
  function serviceThatAnswersLoad(received: { method?: string; url?: string; type?: string; auth?: string; body: Buffer[] }): Promise<Server> {
    const handle = (request: IncomingMessage, response: ServerResponse) => {
      received.method = request.method;
      received.url = request.url;
      received.type = request.headers["content-type"];
      received.auth = request.headers.authorization;
      request.on("data", (chunk: Buffer) => received.body.push(chunk));
      request.on("end", () => response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(loaded)));
    };

    return new Promise((resolve) => {
      const server = createServer(handle);

      server.listen(0, "127.0.0.1", () => resolve(server));
    });
  }

  it("PUTs the tar to /sql-local/<vault>/<name>/load with the token, and the service's body reads back", async () => {
    const received: { method?: string; url?: string; type?: string; auth?: string; body: Buffer[] } = { body: [] };
    const server = await serviceThatAnswersLoad(received);

    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const client = new SandboxClient(url, "tok");
      const { tools } = kit({ files: snapshotFiles(), deps: { sandbox: { client, url, feeds: [], packageHosts: [], image: "", packageCache: "work", buildCommands: [] } as unknown as AgentDeps["sandbox"] } });

      const result = await toolNamed(tools, "sql_local_load").handler({ name: "dev", database: "Shop", snapshot: "shop" });

      assert.equal(received.method, "PUT");
      assert.equal(received.url, "/sql-local/work/dev/load?database=Shop");
      assert.equal(received.type, "application/x-tar");
      assert.equal(received.auth, "Bearer tok");
      assert.deepEqual(tarPaths(Buffer.concat(received.body)), ["02-data/", "snapshot.json", "01-schema-pre.sql", "02-data/001-dbo.t.sql", "03-schema-post.sql"]);
      assert.match(result.text, /Loaded .* into Shop: 1 tables, 1 rows/);
    } finally {
      server.close();
    }
  });
});
