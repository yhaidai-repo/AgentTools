import type { Pool } from "pg";

// A module's schema script, run in one transaction under an advisory lock of its own: two processes that start together
// (or tests on a new database) would otherwise both try CREATE SCHEMA and one fail with a duplicate key.
export async function runSchemaScript(pool: Pool, lockName: string, script: string): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [lockName]);
    await client.query(script);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
