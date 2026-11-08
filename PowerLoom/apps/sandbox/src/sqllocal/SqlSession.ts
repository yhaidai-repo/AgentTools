import { setTimeout as pause } from "node:timers/promises";
import type { Readiness } from "./models/Readiness";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import type { SqlRun } from "./models/SqlRun";
import { refuse, succeed } from "./outcomes";
import type { SqlContainerShell } from "./SqlContainerShell";
import { SQL_USER } from "./sqlLocalNames";
import { COLUMN_SEPARATOR, failureOf, rowsOf } from "./sqlOutput";
import { databaseExistsSql } from "./sqlStatements";

const SQLCMD = "/opt/mssql-tools18/bin/sqlcmd";
const QUERY_DEADLINE_MS = 10 * 60_000;
const SCRIPT_DEADLINE_MS = 30 * 60_000;
const PROBE_DEADLINE_MS = 30_000;

// sqlcmd inside one instance's container, signed in as SA. -C trusts the container's own certificate, -I turns
// QUOTED_IDENTIFIER on (schema scripts with indexed views or filtered indexes need it), -x keeps `$(...)` in data from
// being read as a variable, -f 65001 reads and writes UTF-8. The password goes in the process's environment, never in
// its arguments.
export class SqlSession {
  constructor(
    private readonly shell: SqlContainerShell,
    readonly container: string,
    private readonly password: string,
  ) {}

  /** Runs `sql` and returns the rows it printed; a statement that fails is a 422 with sqlcmd's errors. */
  async query(sql: string, database = "master"): Promise<SqlLocalOutcome<string[][]>> {
    const run = await this.sqlcmd(database, true, ["-Q", `SET NOCOUNT ON; ${sql}`, "-h", "-1", "-W", "-s", COLUMN_SEPARATOR], QUERY_DEADLINE_MS);

    return run.ok ? succeed(rowsOf(run.output)) : refuse(422, failureOf(run.output).join("; "));
  }

  /** Runs a script file inside the container. Without `stopOnError` every batch runs and the errors are in the output. */
  runFile(path: string, database: string, stopOnError: boolean): Promise<SqlRun> {
    return this.sqlcmd(database, stopOnError, ["-i", path], SCRIPT_DEADLINE_MS);
  }

  async databaseExists(database: string): Promise<SqlLocalOutcome<boolean>> {
    const rows = await this.query(databaseExistsSql(database));

    return rows.ok ? succeed(rows.value[0]?.[0] === "1") : rows;
  }

  /** Probes until SQL Server accepts a connection: false when it still doesn't after the last attempt. */
  async waitUntilReady(readiness: Readiness): Promise<boolean> {
    if (readiness.attempts <= 0) {
      return false;
    }

    if (await this.isReady()) {
      return true;
    }

    await pause(readiness.pauseMs);

    return this.waitUntilReady({ ...readiness, attempts: readiness.attempts - 1 });
  }

  private async isReady(): Promise<boolean> {
    const run = await this.sqlcmd("master", true, ["-Q", "SELECT 1"], PROBE_DEADLINE_MS);

    return run.ok;
  }

  private async sqlcmd(database: string, stopOnError: boolean, extra: string[], deadlineMs: number): Promise<SqlRun> {
    const argv = [SQLCMD, "-S", "localhost", "-U", SQL_USER, "-C", "-I", "-x", "-f", "65001", "-d", database, ...(stopOnError ? ["-b"] : []), ...extra];
    const result = await this.shell.run(this.container, argv, { env: [`SQLCMDPASSWORD=${this.password}`], deadlineMs });

    return { ok: result.exitCode === 0, output: `${result.stdout.toString("utf8")}${result.stderr}` };
  }
}
