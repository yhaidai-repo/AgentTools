import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { claimRequestText } from "./claimRequest";
import type { RecordedQuery } from "./models/RecordedQuery";
import { failed, instance, kit, NOW, ok, SA_PASSWORD, TEST_MEMORY_MB, toolNamed } from "./sqlLocalTestKit";

const MINUTE_MS = 60_000;
const published = { vault: "work", name: "dev", host: "powerloom-sql-work-dev", state: "running", createdAt: "2026-11-08T10:00:00Z", hostPort: 14330, recreated: true, previousHostPort: null };
const without = { vault: "work", name: "dev", host: "powerloom-sql-work-dev", state: "running", createdAt: "2026-11-08T10:00:00Z", hostPort: null };
const withPort = { ...without, hostPort: 14330 };

function claimRow(owner: string) {
  return { tool: "sql_local_claim", request: claimRequestText({ name: "dev", minutes: 30, until: new Date(NOW.getTime() + 25 * MINUTE_MS), owner, note: "rebuilding orders" }) };
}

describe("sql_local_publish", () => {
  it("recreates a server that has no port on the PC and says what it did", async () => {
    const { tools, calls, entries } = kit({ answers: { listSql: ok([without]), publishSqlPort: ok(published) } });

    const result = await toolNamed(tools, "sql_local_publish").handler({ name: "dev" });

    assert.deepEqual(calls.map((call) => call.method), ["listSql", "publishSqlPort"]);
    assert.deepEqual(calls[1].args, ["work", "dev", { hostPort: undefined, preferredHostPort: undefined }]);
    assert.equal(result.isError, undefined);
    assert.match(result.text, /Published dev at localhost,14330 on this PC \(127\.0\.0\.1 only\)/);
    assert.match(result.text, /It had no port on this PC before/);
    assert.match(result.text, /stopped, removed and created again with the port, on the same data and backup volumes/);
    assert.match(result.text, /databases, backups and template were kept/);
    assert.match(result.text, /Local SQL connection dev still points at powerloom-sql-work-dev/);
    assert.equal(entries[0].tool, "sql_local_publish");
    assert.equal(entries[0].resource, "dev");
    assert.equal(entries[0].request, "publish a port of dev");
    assert.equal(entries[0].outcome, "ok");
  });

  it("passes the port it is asked for on, and names the one the server had", async () => {
    const moved = { ...published, hostPort: 15000, previousHostPort: 14330 };
    const { tools, calls, entries } = kit({ answers: { listSql: ok([withPort]), publishSqlPort: ok(moved) } });

    const result = await toolNamed(tools, "sql_local_publish").handler({ name: "dev", port: 15000 });

    assert.deepEqual(calls[1].args, ["work", "dev", { hostPort: 15000, preferredHostPort: undefined }]);
    assert.match(result.text, /Published dev at localhost,15000/);
    assert.match(result.text, /It published localhost,14330 before/);
    assert.equal(entries[0].request, "publish a port of dev (15000)");
  });

  it("leaves a server that has a port alone, without calling the service or the guard", async () => {
    const { tools, calls, queries } = kit({ answers: { listSql: ok([withPort]) } });

    const result = await toolNamed(tools, "sql_local_publish").handler({ name: "dev" });

    assert.deepEqual(calls.map((call) => call.method), ["listSql"]);
    assert.deepEqual(queries, []);
    assert.match(result.text, /dev publishes localhost,14330 on this PC \(127\.0\.0\.1 only\) already: nothing was changed/);
  });

  it("also leaves it alone when the port asked for is the one it has", async () => {
    const { tools, calls } = kit({ answers: { listSql: ok([withPort]) } });

    await toolNamed(tools, "sql_local_publish").handler({ name: "dev", port: 14330 });

    assert.deepEqual(calls.map((call) => call.method), ["listSql"]);
  });

  it("says nothing was changed when the service found the port in place", async () => {
    const { tools } = kit({ answers: { listSql: ok([without]), publishSqlPort: ok({ ...published, recreated: false, previousHostPort: 14330 }) } });

    const result = await toolNamed(tools, "sql_local_publish").handler({ name: "dev" });

    assert.match(result.text, /already: nothing was changed/);
  });

  it("is refused, and the container not touched, while another owner holds a claim", async () => {
    const logRows = (query: RecordedQuery) => (query.groupBy.length > 0 ? [] : [claimRow("powerloom-run-9")]);
    const { tools, calls, entries } = kit({ answers: { listSql: ok([without]), publishSqlPort: ok(published) }, logRows });

    const result = await toolNamed(tools, "sql_local_publish").handler({ name: "dev" });

    assert.equal(result.isError, true);
    assert.match(result.text, /dev is claimed by powerloom-run-9 for another 25 min/);
    assert.match(result.text, /port change \(a restart\) of it is refused while the claim holds/);
    assert.equal(calls.some((call) => call.method === "publishSqlPort"), false);
    assert.equal(entries[0].outcome, "refused");
  });

  it("is refused when another agent wrote to the server in the last 15 minutes", async () => {
    const writes = [{ agentId: "data-fixer", runId: 9, tool: "sql_execute", writes: 3, lastAt: new Date(NOW.getTime() - 4 * MINUTE_MS) }];
    const { tools, calls } = kit({ answers: { listSql: ok([without]), publishSqlPort: ok(published) }, logRows: (query: RecordedQuery) => (query.groupBy.length > 0 ? writes : []) });

    const result = await toolNamed(tools, "sql_local_publish").handler({ name: "dev" });

    assert.equal(result.isError, true);
    assert.match(result.text, /data-fixer \(run 9\) changed dev 4 min ago/);
    assert.equal(calls.some((call) => call.method === "publishSqlPort"), false);
  });

  it("passes the service's refusal on as it is (port in use, unknown server)", async () => {
    const { tools } = kit({ answers: { listSql: ok([without]), publishSqlPort: failed("The host port 15000 is in use", "refused") } });

    const result = await toolNamed(tools, "sql_local_publish").handler({ name: "dev", port: 15000 });

    assert.equal(result.isError, true);
    assert.match(result.text, /host port 15000 is in use/);
  });

  it("stops when the service does not list the servers", async () => {
    const { tools, calls } = kit({ answers: { listSql: failed("the service is down") } });

    const result = await toolNamed(tools, "sql_local_publish").handler({ name: "dev" });

    assert.equal(result.isError, true);
    assert.deepEqual(calls.map((call) => call.method), ["listSql"]);
  });

  it("asks for the user's go-ahead like the other destructive actions, and rejects a port outside 1024 to 65535", () => {
    const { tools } = kit();
    const tool = toolNamed(tools, "sql_local_publish");
    const port = (tool.input as Record<string, { safeParse: (value: unknown) => { success: boolean } }>).port;

    assert.equal(tool.annotations?.destructive, true);
    assert.equal(port.safeParse(14330).success, true);
    assert.equal(port.safeParse(undefined).success, true);
    assert.equal(port.safeParse(80).success, false);
    assert.equal(port.safeParse(70000).success, false);
    assert.equal(port.safeParse(15000.5).success, false);
  });

  it("is refused while the vault's Local SQL is off", async () => {
    const { tools, calls } = kit({ localSqlOn: false });

    const result = await toolNamed(tools, "sql_local_publish").handler({ name: "dev" });

    assert.equal(result.isError, true);
    assert.deepEqual(calls, []);
  });
});

describe("sql_local_provision with a host port", () => {
  it("passes the port asked for to the service and shows where the PC reaches the new server", async () => {
    const { tools, calls, fetched, entries } = kit({ answers: { provisionSql: ok({ ...instance, hostPort: 15000 }) } });

    const result = await toolNamed(tools, "sql_local_provision").handler({ name: "dev", port: 15000 });

    assert.deepEqual(calls[1].args, ["work", "dev", TEST_MEMORY_MB, { hostPort: 15000, preferredHostPort: undefined }]);
    assert.match(result.text, /From this PC \(127\.0\.0\.1 only\): localhost,15000/);
    assert.equal(entries[0].request, "provision dev on port 15000");
    assert.equal(result.text.includes(SA_PASSWORD), false);
    assert.match(JSON.parse(fetched[0].body).connectionString, /^Server=powerloom-sql-work-dev,1433;/);
  });

  it("registers the connection with the name inside PowerLoom's network, and the port of the PC beside it", async () => {
    const { tools, fetched } = kit({ answers: { provisionSql: ok(instance) } });

    await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.doesNotMatch(JSON.parse(fetched[0].body).connectionString, /localhost|14330/);
    assert.equal(JSON.parse(fetched[0].body).hostPort, 14330);
  });

  it("shows the port a server has that exists and is registered already, and the one it lacks", async () => {
    const connection = [{ name: "dev", server: "powerloom-sql-work-dev" }];
    const has = kit({ answers: { listSql: ok([withPort]) }, localConnections: connection });
    const lacks = kit({ answers: { listSql: ok([without]) }, localConnections: connection });

    const withText = await toolNamed(has.tools, "sql_local_provision").handler({ name: "dev" });
    const withoutText = await toolNamed(lacks.tools, "sql_local_provision").handler({ name: "dev" });

    assert.match(withText.text, /From this PC \(127\.0\.0\.1 only\): localhost,14330/);
    assert.match(withoutText.text, /publishes no port on this PC: sql_local_publish gives it one/);
  });

  it("does not move a server that exists, but says that sql_local_publish would, when another port is asked for", async () => {
    const { tools, calls } = kit({ answers: { listSql: ok([withPort]) }, localConnections: [{ name: "dev", server: "powerloom-sql-work-dev", hostPort: 14330 }] });

    const result = await toolNamed(tools, "sql_local_provision").handler({ name: "dev", port: 15000 });

    assert.deepEqual(calls.map((call) => call.method), ["listSql"]);
    assert.match(result.text, /published at localhost,14330 on this PC \(127\.0\.0\.1 only\), not on the port 15000 wanted: .*sql_local_publish with that port/);
  });
});

describe("sql_local_status and sql_local_list with a host port", () => {
  it("status shows the address of the PC", async () => {
    const { tools } = kit({ answers: { listSql: ok([withPort]) } });

    const result = await toolNamed(tools, "sql_local_status").handler({ name: "dev" });

    assert.match(result.text, /dev is running \(powerloom-sql-work-dev\)\. From this PC: localhost,14330 \(127\.0\.0\.1 only\)\./);
  });

  it("status says there is no port and what gives one", async () => {
    const { tools } = kit({ answers: { listSql: ok([without]) } });

    const result = await toolNamed(tools, "sql_local_status").handler({ name: "dev" });

    assert.match(result.text, /No port is published on this PC: sql_local_publish gives dev one\./);
  });

  it("list shows none for a server without a port", async () => {
    const { tools } = kit({ answers: { listSql: ok([without]) } });

    const result = await toolNamed(tools, "sql_local_list").handler({});

    assert.match(result.text, /\| dev \| running \| powerloom-sql-work-dev \| none \|/);
  });
});

describe("the port a Local SQL connection remembers", () => {
  const registered = (extra: object = {}) => [{ name: "dev", server: "powerloom-sql-work-dev", ...extra }];

  it("is registered with the connection when a server is provisioned", async () => {
    const { tools, fetched } = kit({ answers: { provisionSql: ok(instance) } });

    await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.equal(JSON.parse(fetched[0].body).hostPort, 14330);
  });

  it("is asked for again, as the preferred port, when a server of the same name is provisioned over a connection that kept it", async () => {
    const { tools, calls, fetched } = kit({ answers: { provisionSql: ok(instance) }, localConnections: registered({ hostPort: 14330, enabled: false }) });

    const result = await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.deepEqual(calls[1].args, ["work", "dev", TEST_MEMORY_MB, { hostPort: undefined, preferredHostPort: 14330 }]);
    assert.match(result.text, /From this PC \(127\.0\.0\.1 only\): localhost,14330/);
    assert.match(result.text, /was switched off and is on again/);
    assert.equal(fetched.length, 1);
    assert.equal(fetched[0].url, "http://powerloom:8080/api/vaults/work/local-sql/connections/dev/enabled");
    assert.deepEqual(JSON.parse(fetched[0].body), { enabled: true });
  });

  it("says so, and stores the new port, when the remembered one was taken meanwhile", async () => {
    const { tools, fetched } = kit({ answers: { provisionSql: ok({ ...instance, hostPort: 14331 }) }, localConnections: registered({ hostPort: 14330 }) });

    const result = await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.match(result.text, /published at localhost,14331 on this PC \(127\.0\.0\.1 only\), not on the port 14330 wanted/);
    assert.match(result.text, /remembers localhost,14331 now \(it was localhost,14330\)/);
    assert.equal(fetched[0].method, "PUT");
    assert.equal(fetched[0].url, "http://powerloom:8080/api/vaults/work/local-sql/connections/dev/host-port");
    assert.deepEqual(JSON.parse(fetched[0].body), { hostPort: 14331 });
  });

  it("is overruled by the port the call names, which is sent as the one that must be free", async () => {
    const { tools, calls } = kit({ answers: { provisionSql: ok({ ...instance, hostPort: 15000 }) }, localConnections: registered({ hostPort: 14330 }) });

    await toolNamed(tools, "sql_local_provision").handler({ name: "dev", port: 15000 });

    assert.deepEqual(calls[1].args, ["work", "dev", TEST_MEMORY_MB, { hostPort: 15000, preferredHostPort: 14330 }]);
  });

  it("is stored for a server that exists and whose connection has none", async () => {
    const { tools, fetched } = kit({ answers: { listSql: ok([withPort]) }, localConnections: registered() });

    const result = await toolNamed(tools, "sql_local_provision").handler({ name: "dev" });

    assert.match(result.text, /remembers localhost,14330 now/);
    assert.deepEqual(JSON.parse(fetched[0].body), { hostPort: 14330 });
  });

  it("is passed to the publish as the preferred port, and stored with the connection after it", async () => {
    const { tools, calls, fetched } = kit({ answers: { listSql: ok([without]), publishSqlPort: ok({ ...published, hostPort: 14331 }) }, localConnections: registered({ hostPort: 14330 }) });

    const result = await toolNamed(tools, "sql_local_publish").handler({ name: "dev" });

    assert.deepEqual(calls[1].args, ["work", "dev", { hostPort: undefined, preferredHostPort: 14330 }]);
    assert.match(result.text, /remembers localhost,14331 now \(it was localhost,14330\)/);
    assert.deepEqual(JSON.parse(fetched[0].body), { hostPort: 14331 });
  });

  it("is left alone by a publish when the server has it already", async () => {
    const { tools, fetched } = kit({ answers: { listSql: ok([withPort]) }, localConnections: registered({ hostPort: 14330 }) });

    await toolNamed(tools, "sql_local_publish").handler({ name: "dev" });

    assert.deepEqual(fetched, []);
  });

  it("is not touched on a connection of that name that points at another server", async () => {
    const { tools, fetched } = kit({ answers: { listSql: ok([without]), publishSqlPort: ok(published) }, localConnections: [{ name: "dev", server: "localhost" }] });

    await toolNamed(tools, "sql_local_publish").handler({ name: "dev" });

    assert.deepEqual(fetched, []);
  });

  it("is reported when the API refuses to store it", async () => {
    const { tools } = kit({ answers: { listSql: ok([without]), publishSqlPort: ok(published) }, localConnections: registered(), registrationStatus: 500, registrationBody: JSON.stringify({ title: "database is down" }) });

    const result = await toolNamed(tools, "sql_local_publish").handler({ name: "dev" });

    assert.equal(result.isError, true);
    assert.match(result.text, /Storing the port 14330 with the Local SQL connection dev failed: database is down/);
  });
});

describe("what sql_local_publish says", () => {
  it("never prints null: a recreated server without a port is reported as it is", async () => {
    const { tools } = kit({ answers: { listSql: ok([without]), publishSqlPort: ok({ ...published, hostPort: null }) } });

    const result = await toolNamed(tools, "sql_local_publish").handler({ name: "dev" });

    assert.doesNotMatch(result.text, /null/);
    assert.match(result.text, /publishes no port on this PC/);
  });

  it("says a server that was stopped is left stopped", async () => {
    const { tools } = kit({ answers: { listSql: ok([without]), publishSqlPort: ok({ ...published, state: "created" }) } });

    const result = await toolNamed(tools, "sql_local_publish").handler({ name: "dev" });

    assert.match(result.text, /The container was stopped before and is left stopped \(created\), as it was/);
  });

  it("says SQL Server is still starting when the wait ran out", async () => {
    const { tools } = kit({ answers: { listSql: ok([without]), publishSqlPort: ok({ ...published, state: "starting" }) } });

    const result = await toolNamed(tools, "sql_local_publish").handler({ name: "dev" });

    assert.match(result.text, /SQL Server is still starting/);
  });
});
