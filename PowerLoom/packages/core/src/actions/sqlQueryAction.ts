import type { SqlRowsText } from "@powerloom/sql";
import { z } from "zod";
import type { Action } from "../models/Action";
import type { SqlQueryInput } from "../models/SqlQueryInput";
import { grantedSqlForm } from "../readSql/grantedSqlForm";
import { runGrantedSqlRead } from "../readSql/runGrantedSqlRead";
import { sqlConnectionInput, sqlDatabaseInput } from "../readSql/sqlReadInputs";

const queryInput = (connection: z.ZodType<string>) => z.object({
  connection,
  database: sqlDatabaseInput,
  sql: z.string().min(1).describe("One SELECT, e.g. SELECT TOP 20 Id, Status FROM dbo.Orders WHERE CustomerId = 42 ORDER BY CreatedAt DESC"),
});

// One SELECT: SqlReader refuses anything else and rolls every query back, so sql_execute stays the only way to write.
export const sqlQueryAction: Action<SqlQueryInput, Pick<SqlRowsText, "text">> = {
  name: "sql.query",
  effect: "read",
  description: "Run one read-only SQL Server query (SELECT or WITH … SELECT; T-SQL) and get the rows as a table, at most 200. Writes, EXEC, SET and several statements are refused (changes to a Local SQL connection go through sql_execute). Find tables and columns with sql_describe first; a wrong table or column name answers with what the database has instead, so fix every name it lists before the next try.",
  input: queryInput(sqlConnectionInput),
  sessionForm: (context) => grantedSqlForm(context, sqlQueryAction.description, queryInput),
  run(context, input) {
    return runGrantedSqlRead(context, {
      connection: input.connection,
      database: input.database,
      tool: "sql_query",
      request: input.sql,
      read: (reader, target) => reader.query(target, input.sql, input.database),
    });
  },
};
