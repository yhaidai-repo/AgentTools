import type { SqlRowsText } from "@powerloom/sql";
import { z } from "zod";
import type { Action } from "../models/Action";
import type { SqlDescribeInput } from "../models/SqlDescribeInput";
import { grantedSqlForm } from "../readSql/grantedSqlForm";
import { runGrantedSqlRead } from "../readSql/runGrantedSqlRead";
import { sqlConnectionInput, sqlDatabaseInput } from "../readSql/sqlReadInputs";

const describeInput = (connection: z.ZodType<string>) => z.object({
  connection,
  database: sqlDatabaseInput,
  table: z.string().trim().min(1).optional().describe("A table or view, e.g. dbo.Subscription; leave out to list them all"),
});

export const sqlDescribeAction: Action<SqlDescribeInput, Pick<SqlRowsText, "text">> = {
  name: "sql.describe",
  effect: "read",
  description: "List a database's tables and views, or, with a table, its columns: type, max length, nullable, primary key and the column a foreign key references.",
  input: describeInput(sqlConnectionInput),
  sessionForm: (context) => grantedSqlForm(context, sqlDescribeAction.description, describeInput),
  run(context, input) {
    const { table } = input;
    const read = { connection: input.connection, database: input.database, tool: "sql_describe" };

    if (!table) {
      return runGrantedSqlRead(context, { ...read, request: "list tables", read: (reader, target) => reader.listTables(target, input.database) });
    }

    return runGrantedSqlRead(context, { ...read, request: `describe ${table}`, read: (reader, target) => reader.describeTable(target, table, input.database) });
  },
};
