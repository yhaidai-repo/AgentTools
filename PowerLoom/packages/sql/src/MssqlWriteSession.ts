import type sql from "mssql";
import { BatchCollector } from "./BatchCollector";
import { loadMssql } from "./loadMssql";
import type { BatchOutcome } from "./models/BatchOutcome";
import type { WriteSession } from "./models/WriteSession";

// Waiting on another session's lock past this fails the statement, and the script is rolled back, instead of hanging.
const LOCK_TIMEOUT_MS = 10_000;

// The driver behind a write: one connection and one transaction, a script's batches run as plain batches (like SSMS
// does), so USE, SET options and #temp tables carry from one GO to the next.
export class MssqlWriteSession implements WriteSession {
  private constructor(private readonly driver: typeof sql, private readonly pool: sql.ConnectionPool, private readonly transaction: sql.Transaction) {}

  static async open(config: sql.config): Promise<MssqlWriteSession> {
    const driver = await loadMssql();
    const pool = await new driver.ConnectionPool(config).connect();

    return new MssqlWriteSession(driver, pool, new driver.Transaction(pool));
  }

  async begin(): Promise<void> {
    await this.transaction.begin();
    await new this.driver.Request(this.transaction).batch(`SET LOCK_TIMEOUT ${LOCK_TIMEOUT_MS}`);
  }

  async runBatch(text: string): Promise<BatchOutcome> {
    const collector = new BatchCollector();
    const request = new this.driver.Request(this.transaction);

    request.stream = true;
    request.arrayRowMode = true;
    request.on("recordset", (columns) => collector.startResultSet(columns as unknown as { name: string }[]));
    request.on("row", (row) => collector.addRow(row as unknown as unknown[]));
    request.on("rowsaffected", (count) => collector.addRowsAffected(count));
    request.on("info", (info) => collector.addMessage((info as { message: string }).message));
    request.on("error", (error) => collector.addError(error as Error));

    await request.batch(text);

    return collector.outcome();
  }

  async openTransactions(): Promise<number> {
    const request = new this.driver.Request(this.transaction);

    request.arrayRowMode = true;

    const result = await request.query("SELECT @@TRANCOUNT");

    return (result.recordset[0] as unknown as number[])[0];
  }

  commit(): Promise<void> {
    return this.transaction.commit();
  }

  rollback(): Promise<void> {
    return this.transaction.rollback();
  }

  async close(): Promise<void> {
    await this.pool.close();
  }
}
