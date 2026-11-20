import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDeps } from "../models/AgentDeps";
import { sqlGroups } from "../sqlGroups";
import { SQL_LOCAL_ADMIN_INTEGRATION } from "./sqlLocalIntegration";
import { createSqlLocalTools } from "./sqlLocalTools";
import { context, failed, granted, instance, kit, notGranted, ok, SA_PASSWORD, TEST_MEMORY_MB, toolNamed } from "./sqlLocalTestKit";

const TOOL_NAMES = ["sql_local_provision", "sql_local_publish", "sql_local_list", "sql_local_load", "sql_local_backup", "sql_local_restore", "sql_local_reset", "sql_local_remove", "sql_local_claim", "sql_local_release", "sql_local_status", "sql_local_journal"];
const DESTRUCTIVE = ["sql_local_provision", "sql_local_publish", "sql_local_load", "sql_local_restore", "sql_local_reset", "sql_local_remove"];

describe("createSqlLocalTools", () => {
  it("gives the twelve tools to an agent with the grant while the host has a sandbox service", () => {
    assert.deepEqual(kit().tools.map((tool) => tool.name), TOOL_NAMES);
  });

  it("gives nothing without the grant, even with Local SQL on", () => {
    const { env } = kit();

    assert.deepEqual(createSqlLocalTools(env.deps, notGranted, context), []);
  });

  it("gives nothing where the host has no sandbox service", () => {
    const { env } = kit();

    assert.deepEqual(createSqlLocalTools({ ...env.deps, sandbox: null }, granted, context), []);
  });

  it("is offered even before the vault has a Local SQL connection, as the first server is provisioned before there is one", () => {
    const { tools } = kit({ deps: { localSql: null } });

    assert.equal(tools.length, TOOL_NAMES.length);
  });

  it("marks restore, reset, remove, load, provision and publish destructive, claim and release not, and the journal and status read-only", () => {
    const { tools } = kit();

    for (const tool of tools) {
      assert.equal(tool.annotations?.destructive === true, DESTRUCTIVE.includes(tool.name), tool.name);
    }

    assert.equal(toolNamed(tools, "sql_local_journal").annotations?.readOnly, true);
    assert.equal(toolNamed(tools, "sql_local_status").annotations?.readOnly, true);
    assert.equal(toolNamed(tools, "sql_local_claim").annotations?.readOnly, false);
    assert.equal(toolNamed(tools, "sql_local_release").annotations?.readOnly, false);
  });

  it("is wired into the toolset's SQL groups under the grant's own source", () => {
    const { env } = kit();
    const agent = { ...granted, integrationSpecs: [{ key: SQL_LOCAL_ADMIN_INTEGRATION, label: "Local SQL (provision and back up)", description: "" }] } as unknown as typeof granted;

    const groups = sqlGroups(env.deps as AgentDeps, agent, context);
    const group = groups.find((candidate) => candidate.source === "Local SQL (provision and back up)");

    assert.deepEqual(group?.tools.map((tool) => tool.name), TOOL_NAMES);
  });

  it("lists the snapshot tools under the same grant when the vault has a Read SQL connection and is writable", () => {
    const { env } = kit();
    const deps = { ...env.deps, sql: { reader: {}, connections: [{ name: "dev", server: "db01", database: "App", connectionString: "", enabled: true }] }, docsVault: { readNote: async () => null, writeNote: async () => undefined, deleteDraft: async () => undefined } } as unknown as AgentDeps;
    const agent = { ...granted, integrationSpecs: [{ key: SQL_LOCAL_ADMIN_INTEGRATION, label: "Local SQL (provision and back up)", description: "" }] } as unknown as typeof granted;

    const groups = sqlGroups(deps, agent, context).filter((candidate) => candidate.source === "Local SQL (provision and back up)");

    assert.deepEqual(groups.map((group) => group.tools.map((tool) => tool.name)), [[...TOOL_NAMES, "sql_snapshot_plan", "sql_snapshot_export"]]);
  });

  it("refuses every call while the vault's Local SQL is off, and logs it as refused", async () => {
    const { tools, calls, entries } = kit({ localSqlOn: false });

    const result = await toolNamed(tools, "sql_local_list").handler({});

    assert.equal(result.isError, true);
    assert.match(result.text, /Local SQL is off/);
    assert.deepEqual(calls, []);
    assert.equal(entries[0].outcome, "refused");
  });
});

describe("sql_local_provision", () => {
  it("starts the server, registers the connection through PowerLoom's API and never shows the password", async () => {
    const { tools, calls, fetched, entries } = kit({ answers: { provisionSql: ok(instance) } });

    const result = await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.deepEqual(calls.map((call) => call.method), ["listSql", "provisionSql"]);
    assert.deepEqual(calls[1].args, ["work", "dev", TEST_MEMORY_MB, { hostPort: undefined, preferredHostPort: undefined }]);
    assert.equal(fetched.length, 1);
    assert.equal(fetched[0].method, "POST");
    assert.equal(fetched[0].url, "http://powerloom:8080/api/vaults/work/local-sql/connections");
    assert.deepEqual(JSON.parse(fetched[0].body), { name: "dev", connectionString: `Server=powerloom-sql-work-dev,1433;User ID=sa;Password=${SA_PASSWORD};TrustServerCertificate=True`, hostPort: 14330 });
    assert.equal(result.isError, undefined);
    assert.match(result.text, /Started the local SQL Server dev/);
    assert.match(result.text, /powerloom-sql-work-dev,1433/);
    assert.equal(result.text.includes(SA_PASSWORD), false);
    assert.equal(JSON.stringify(entries).includes(SA_PASSWORD), false);
  });

  it("logs the call against the server's own name, with a request that holds no password", async () => {
    const { tools, entries } = kit({ answers: { provisionSql: ok(instance) } });

    await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.equal(entries.length, 1);
    assert.equal(entries[0].tool, "sql_local_provision");
    assert.equal(entries[0].kind, "sql");
    assert.equal(entries[0].resource, "dev");
    assert.equal(entries[0].target, "powerloom-sql-work-dev");
    assert.equal(entries[0].request, "provision dev");
    assert.equal(entries[0].outcome, "ok");
  });

  it("adopts a server that exists already instead of provisioning it again", async () => {
    const existing = { vault: "work", name: "dev", host: "powerloom-sql-work-dev", state: "running", createdAt: "2026-11-08T10:00:00Z" };
    const { tools, calls, fetched } = kit({ answers: { listSql: ok([existing]), sqlConnection: ok(instance) } });

    const result = await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.deepEqual(calls.map((call) => call.method), ["listSql", "sqlConnection"]);
    assert.equal(fetched.length, 1);
    assert.match(result.text, /existed already/);
  });

  it("refuses a name a Read SQL connection has, before starting anything", async () => {
    const readSql = { connections: [{ name: "Dev", server: "sql01", database: "Shop", connectionString: "", enabled: true }] };
    const { tools, calls, fetched } = kit({ deps: { sql: readSql as unknown as AgentDeps["sql"] } });

    const result = await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.equal(result.isError, true);
    assert.match(result.text, /Read SQL connection/);
    assert.deepEqual(calls, []);
    assert.deepEqual(fetched, []);
  });

  it("refuses a name whose Local SQL connection points at another server, before starting anything", async () => {
    const { tools, calls, fetched } = kit({ localConnections: [{ name: "dev", server: "localhost" }] });

    const result = await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.equal(result.isError, true);
    assert.match(result.text, /points at another server \(localhost\)/);
    assert.deepEqual(calls.map((call) => call.method), ["listSql"]);
    assert.deepEqual(fetched, []);
  });

  it("starts a server whose name is registered already for this instance's host, without registering it again", async () => {
    const { tools, calls, fetched } = kit({ answers: { provisionSql: ok(instance) }, localConnections: [{ name: "dev", server: "powerloom-sql-work-dev", hostPort: 14330 }] });

    const result = await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.deepEqual(calls.map((call) => call.method), ["listSql", "provisionSql"]);
    assert.deepEqual(fetched, []);
    assert.equal(result.isError, undefined);
    assert.match(result.text, /Started the local SQL Server dev/);
    assert.match(result.text, /registered already and points at it/);
  });

  it("does nothing more when the server exists and its connection is registered", async () => {
    const existing = { vault: "work", name: "dev", host: "powerloom-sql-work-dev", state: "running", createdAt: "2026-11-08T10:00:00Z" };
    const { tools, calls, fetched } = kit({ answers: { listSql: ok([existing]) }, localConnections: [{ name: "Dev", server: "tcp:powerloom-sql-work-dev,1433" }] });

    const result = await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.deepEqual(calls.map((call) => call.method), ["listSql"]);
    assert.deepEqual(fetched, []);
    assert.equal(result.isError, undefined);
    assert.match(result.text, /registered as the Local SQL connection dev already/);
  });

  it("takes the host from the service's answer, not from its naming rule", async () => {
    const existing = { vault: "work", name: "dev", host: "sql-box-7", state: "running", createdAt: "2026-11-08T10:00:00Z" };
    const connection = { ...instance, host: "sql-box-7" };
    const { tools, fetched } = kit({ answers: { listSql: ok([existing]), sqlConnection: ok(connection) } });

    const result = await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.match(JSON.parse(fetched[0].body).connectionString, /^Server=sql-box-7,1433;/);
    assert.match(result.text, /\(sql-box-7, state running\)/);
    assert.match(result.text, /server sql-box-7,1433/);
  });

  it("says a fresh server has no databases of yours, and an adopted one does not", async () => {
    const existing = { vault: "work", name: "dev", host: "powerloom-sql-work-dev", state: "running", createdAt: "2026-11-08T10:00:00Z" };
    const fresh = kit({ answers: { provisionSql: ok(instance) } });
    const adopted = kit({ answers: { listSql: ok([existing]), sqlConnection: ok(instance) } });

    const started = await toolNamed(fresh.tools, "sql_local_provision").handler({ name: "dev" });
    const found = await toolNamed(adopted.tools, "sql_local_provision").handler({ name: "dev" });

    assert.match(started.text, /no databases of yours yet/);
    assert.equal(found.text.includes("no databases of yours"), false);
    assert.match(found.text, /Its databases are listed by sql_databases/);
  });

  it("tells the agent the server runs but is not registered when PowerLoom refuses, with the password cut out of the reason", async () => {
    const reason = JSON.stringify({ detail: `connection refused for Password=${SA_PASSWORD}` });
    const { tools, entries } = kit({ answers: { provisionSql: ok(instance) }, registrationStatus: 400, registrationBody: reason });

    const result = await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.equal(result.isError, true);
    assert.match(result.text, /is running, but registering it/);
    assert.match(result.text, /Password=\*\*\*/);
    assert.equal(result.text.includes(SA_PASSWORD), false);
    assert.equal(JSON.stringify(entries).includes(SA_PASSWORD), false);
    assert.equal(entries[0].outcome, "failed");
  });

  it("passes the service's failure on as it is, and registers nothing", async () => {
    const { tools, fetched } = kit({ answers: { provisionSql: failed("Docker has no image mcr") } });

    const result = await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.equal(result.isError, true);
    assert.equal(result.text, "Docker has no image mcr");
    assert.deepEqual(fetched, []);
  });

  it("rejects a name the service would refuse", () => {
    const { tools } = kit();
    const name = (toolNamed(tools, "sql_local_provision").input as Record<string, { safeParse: (value: unknown) => { success: boolean } }>).name;

    assert.equal(name.safeParse("dev-2").success, true);
    assert.equal(name.safeParse("Dev").success, false);
    assert.equal(name.safeParse("-dev").success, false);
    assert.equal(name.safeParse("a".repeat(32)).success, false);
  });
});

describe("sql_local_list", () => {
  it("lists the vault's servers as a table", async () => {
    const listed = [{ vault: "work", name: "dev", host: "powerloom-sql-work-dev", state: "running", createdAt: "2026-11-08T10:00:00Z", hostPort: 14330 }];
    const { tools, calls, entries } = kit({ answers: { listSql: ok(listed) } });

    const result = await toolNamed(tools, "sql_local_list").handler({});

    assert.deepEqual(calls[0], { method: "listSql", args: ["work"] });
    assert.match(result.text, /\| name \| state \| host \| on this PC \| created \|/);
    assert.match(result.text, /\| dev \| running \| powerloom-sql-work-dev \| localhost,14330 \|/);
    assert.equal(entries[0].rows, 1);
  });

  it("adds a server's backups when it is named", async () => {
    const backups = [{ id: "b1", label: "before cleanup", kind: "manual", database: "Shop", createdAt: "2026-11-08T11:00:00Z", sizeBytes: 2048 }];
    const { tools, calls } = kit({ answers: { listSqlBackups: ok(backups) } });

    const result = await toolNamed(tools, "sql_local_list").handler({ name: "dev" });

    assert.deepEqual(calls.map((call) => call.method), ["listSql", "listSqlBackups"]);
    assert.match(result.text, /\| b1 \| manual \| Shop \| before cleanup \|/);
  });

  it("says so when there is no server yet", async () => {
    const { tools } = kit();

    const result = await toolNamed(tools, "sql_local_list").handler({});

    assert.match(result.text, /sql_local_provision starts one/);
  });
});

describe("sql_local_backup, sql_local_restore, sql_local_reset and sql_local_remove", () => {
  it("backs a database up with its label", async () => {
    const { tools, calls, entries } = kit({ answers: { createSqlBackup: ok({ id: "b2", label: "x", kind: "manual", database: "Shop", createdAt: "", sizeBytes: 4096 }) } });

    const result = await toolNamed(tools, "sql_local_backup").handler({ name: "dev", database: "Shop", label: "before cleanup" });

    assert.deepEqual(calls[0], { method: "createSqlBackup", args: ["work", "dev", { database: "Shop", label: "before cleanup" }] });
    assert.match(result.text, /as b2/);
    assert.equal(entries[0].request, "backup Shop (before cleanup)");
  });

  it("restores over the database and lists what the restore discarded", async () => {
    const restored = { restoredAs: "Shop", autoBackupId: "a1", discarded: [{ table: "dbo.Orders", rowsBefore: 120, rowsAfter: 100 }] };
    const { tools, calls } = kit({ answers: { restoreSql: ok(restored) } });

    const result = await toolNamed(tools, "sql_local_restore").handler({ name: "dev", backup: "b1", database: "Shop" });

    assert.deepEqual(calls[0].args, ["work", "dev", { backup: "b1", database: "Shop", asDatabase: undefined }]);
    assert.match(result.text, /automatic backup a1/);
    assert.match(result.text, /dbo\.Orders: 120 rows before, 100 after/);
  });

  it("restores under a new name and says nothing was replaced", async () => {
    const restored = { restoredAs: "Shop_check", autoBackupId: null, discarded: [] };
    const { tools, entries } = kit({ answers: { restoreSql: ok(restored) } });

    const result = await toolNamed(tools, "sql_local_restore").handler({ name: "dev", backup: "template", database: "Shop", asDatabase: "Shop_check" });

    assert.match(result.text, /under the new name Shop_check; nothing was replaced/);
    assert.equal(entries[0].request, "restore template of Shop as Shop_check");
  });

  it("resets a database to the template and names the automatic backup", async () => {
    const reset = { restoredAs: "Shop", autoBackupId: "a2", discarded: [{ table: "dbo.Customers", rowsBefore: 5, rowsAfter: 7 }] };
    const { tools, calls } = kit({ answers: { resetSql: ok(reset) } });

    const result = await toolNamed(tools, "sql_local_reset").handler({ name: "dev", database: "Shop" });

    assert.deepEqual(calls[0], { method: "resetSql", args: ["work", "dev", "Shop"] });
    assert.match(result.text, /automatic backup a2/);
    assert.match(result.text, /dbo\.Customers: 5 rows before, 7 after/);
  });

  it("removes the container and keeps the volumes unless asked", async () => {
    const { tools, calls } = kit();

    const kept = await toolNamed(tools, "sql_local_remove").handler({ name: "dev" });
    const dropped = await toolNamed(tools, "sql_local_remove").handler({ name: "dev", volumes: true });

    assert.deepEqual(calls.filter((call) => call.method === "removeSql").map((call) => call.args), [["work", "dev", false], ["work", "dev", true]]);
    assert.match(kept.text, /its data and backups are kept/);
    assert.match(dropped.text, /deleted its data and backups/);
  });

  it("also unregisters the Local SQL connection of that name, and says so", async () => {
    const { tools, fetched } = kit({ localConnections: [{ name: "dev", server: "powerloom-sql-work-dev,1433" }] });

    const result = await toolNamed(tools, "sql_local_remove").handler({ name: "dev", volumes: true });

    assert.equal(fetched.length, 1);
    assert.equal(fetched[0].method, "DELETE");
    assert.equal(fetched[0].url, "http://powerloom:8080/api/vaults/work/local-sql/connections/dev");
    assert.match(result.text, /Removed the container of dev/);
    assert.match(result.text, /Unregistered the Local SQL connection dev/);
    assert.equal(result.isError, undefined);
  });

  it("keeps the Local SQL connection, switched off and with its port, while the data is kept", async () => {
    const { tools, fetched } = kit({ localConnections: [{ name: "dev", server: "powerloom-sql-work-dev,1433", hostPort: 14330 }] });

    const result = await toolNamed(tools, "sql_local_remove").handler({ name: "dev" });

    assert.equal(fetched.length, 1);
    assert.equal(fetched[0].method, "PUT");
    assert.equal(fetched[0].url, "http://powerloom:8080/api/vaults/work/local-sql/connections/dev/enabled");
    assert.deepEqual(JSON.parse(fetched[0].body), { enabled: false });
    assert.match(result.text, /Switched off the Local SQL connection dev; it keeps the server's port/);
    assert.equal(result.isError, undefined);
  });

  it("reports the removal and the failure when unregistering fails", async () => {
    const { tools, fetched, entries } = kit({ localConnections: [{ name: "dev", server: "powerloom-sql-work-dev" }], registrationStatus: 500, registrationBody: JSON.stringify({ title: "database is down" }) });

    const result = await toolNamed(tools, "sql_local_remove").handler({ name: "dev", volumes: true });

    assert.equal(fetched.length, 1);
    assert.match(result.text, /Removed the container of dev/);
    assert.match(result.text, /Unregistering the Local SQL connection dev failed: database is down/);
    assert.equal(entries[0].outcome, "ok");
    assert.match(entries[0].reason ?? "", /Unregistering the Local SQL connection dev failed/);
  });

  it("reports the failure to switch the connection off when the data is kept", async () => {
    const { tools } = kit({ localConnections: [{ name: "dev", server: "powerloom-sql-work-dev" }], registrationStatus: 500, registrationBody: JSON.stringify({ title: "database is down" }) });

    const result = await toolNamed(tools, "sql_local_remove").handler({ name: "dev" });

    assert.match(result.text, /Switching off the Local SQL connection dev failed: database is down/);
  });

  it("leaves a Local SQL connection of that name that points at another server alone", async () => {
    const { tools, fetched } = kit({ localConnections: [{ name: "dev", server: "localhost" }] });

    const result = await toolNamed(tools, "sql_local_remove").handler({ name: "dev" });

    assert.deepEqual(fetched, []);
    assert.match(result.text, /points at another server \(localhost\) and was left alone/);
  });

  it("takes the host to compare from the service's list", async () => {
    const existing = { vault: "work", name: "dev", host: "sql-box-7", state: "running", createdAt: "2026-11-08T10:00:00Z" };
    const { tools, fetched } = kit({ answers: { listSql: ok([existing]) }, localConnections: [{ name: "dev", server: "sql-box-7" }] });

    await toolNamed(tools, "sql_local_remove").handler({ name: "dev" });

    assert.equal(fetched.length, 1);
  });

  it("has nothing to unregister when no connection is registered, and unregisters nothing when the service refuses the removal", async () => {
    const none = kit();
    const refused = kit({ answers: { removeSql: failed("dev is not a local SQL Server of this vault.") }, localConnections: [{ name: "dev", server: "powerloom-sql-work-dev" }] });

    const absent = await toolNamed(none.tools, "sql_local_remove").handler({ name: "dev" });
    const rejected = await toolNamed(refused.tools, "sql_local_remove").handler({ name: "dev" });

    assert.deepEqual(none.fetched, []);
    assert.match(absent.text, /No Local SQL connection of that name was registered/);
    assert.deepEqual(refused.fetched, []);
    assert.equal(rejected.isError, true);
  });

  it("logs a refusal of the service as refused and a failure as failed", async () => {
    const refused = kit({ answers: { resetSql: failed("There is no template: load a snapshot first.", "refused") } });
    const broken = kit({ answers: { resetSql: failed("the service is down") } });

    await toolNamed(refused.tools, "sql_local_reset").handler({ name: "dev", database: "Shop" });
    await toolNamed(broken.tools, "sql_local_reset").handler({ name: "dev", database: "Shop" });

    assert.equal(refused.entries[0].outcome, "refused");
    assert.equal(broken.entries[0].outcome, "failed");
  });
});
