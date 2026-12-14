import type sql from "mssql";
import { loadMssql } from "./loadMssql";
import { configOf } from "./SqlReader";
import { readOnlyProblem } from "./readOnlyStatement";
import type { SqlRunner } from "./snapshot/models/SqlRunner";

// A snapshot reads a whole database, one query per table: more time than a chat query, one connection for all of them,
// and every row (the planner and the exporter shape their own queries, so none is cut at the chat reader's 200 rows).
const QUERY_TIMEOUT_MS = 600_000;
const LOCK_TIMEOUT_MS = 5_000;

// The snapshot's reader of the source server (user decision 2026-11-07: a backend runner, apart from the chat's
// sql_query). It keeps SqlReader's guards: one SELECT or WITH ... SELECT per query, read-only intent, READ UNCOMMITTED so
// the app's writers are never blocked, every query rolled back.
export class SnapshotSource {
  private constructor(private readonly pool: sql.ConnectionPool) {}

  static async open(connectionString: string, database?: string): Promise<SnapshotSource> {
    const driver = await loadMssql();
    const config = { ...(await configOf(connectionString, database)), requestTimeout: QUERY_TIMEOUT_MS };

    return new SnapshotSource(await new driver.ConnectionPool(config).connect());
  }

  readonly run: SqlRunner = async (text) => {
    const problem = readOnlyProblem(text);

    if (problem) {
      throw new Error(problem);
    }

    return this.readRows(text);
  };

  close(): Promise<void> {
    return this.pool.close();
  }

  private async readRows(text: string): Promise<unknown[][]> {
    const driver = await loadMssql();
    const transaction = new driver.Transaction(this.pool);

    await transaction.begin(driver.ISOLATION_LEVEL.READ_UNCOMMITTED);

    try {
      const request = new driver.Request(transaction);

      request.arrayRowMode = true;
      const result = await request.query(`SET LOCK_TIMEOUT ${LOCK_TIMEOUT_MS};\n${text}`);

      const recordsets = result.recordsets as unknown as unknown[][][];

      return recordsets[0] ?? [];
    } finally {
      await transaction.rollback().catch(() => undefined);
    }
  }
}
