import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SandboxAnswer, SandboxClient, SqlHostAddress } from "@powerloom/sandbox";
import { SqlWriter } from "@powerloom/sql";
import { sandboxSqlHosts } from "./sandboxSqlHosts";

const CONTAINER = "powerloom-sql-work-projects-pvs";
const ADDRESS = "172.18.0.5";

function clientAnswering(answer: SandboxAnswer<SqlHostAddress[]>): Pick<SandboxClient, "sqlHosts"> {
  return { sqlHosts: async () => answer };
}

describe("sandboxSqlHosts", () => {
  it("lists the name and the address of every host the sandbox service vouches for", async () => {
    const hosts = sandboxSqlHosts(() => clientAnswering({ ok: true, value: [{ host: CONTAINER, address: ADDRESS }, { host: "powerloom-sql-shop-dev", address: "172.18.0.6" }] }));

    assert.deepEqual(await hosts(), [{ name: CONTAINER, address: ADDRESS }, { name: "powerloom-sql-shop-dev", address: "172.18.0.6" }]);
  });

  it("lists none where the host has no sandbox service", async () => {
    assert.deepEqual(await sandboxSqlHosts(() => null)(), []);
  });

  it("lists none when the service does not answer, never a guess", async () => {
    const hosts = sandboxSqlHosts(() => clientAnswering({ ok: false, message: "the service is down", failure: "failed" }));

    assert.deepEqual(await hosts(), []);
  });

  it("is what lets sql_execute's writer accept the provisioned container, only while its name resolves to its address", async () => {
    const calls: string[] = [];
    const session = { begin: async () => {}, runBatch: async () => ({ rowsAffected: [], resultSets: [], omittedResultSets: 0, messages: [] }), openTransactions: async () => 1, commit: async () => {}, rollback: async () => { calls.push("rollback"); }, close: async () => {} };
    const source = sandboxSqlHosts(() => clientAnswering({ ok: true, value: [{ host: CONTAINER, address: ADDRESS }] }));
    const own = `Server=${CONTAINER},1433;Database=Pvs_Development;User ID=sa;Password=secret;TrustServerCertificate=True`;
    const stranger = "Server=powerloom-sql-someone-else,1433;Database=Pvs_Development;User ID=sa;Password=secret";
    const answers = new Map([[CONTAINER, [ADDRESS]]]);
    const writer = new SqlWriter(async () => (calls.push("open"), session), async (host) => answers.get(host) ?? ["10.0.0.66"], source);

    const dry = await writer.execute(own, "UPDATE dbo.Account SET Active = 0", { dryRun: true });
    const refused = await writer.execute(stranger, "UPDATE dbo.Account SET Active = 0", { dryRun: true });

    answers.set(CONTAINER, ["10.0.0.66"]);

    const spoofed = await writer.execute(own, "UPDATE dbo.Account SET Active = 0", { dryRun: true });

    assert.equal(dry.ok, true);
    assert.equal(!refused.ok && refused.refused, true);
    assert.equal(!spoofed.ok && spoofed.refused, true);
    assert.deepEqual(calls, ["open", "rollback"]);
  });
});
