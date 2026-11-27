import type { SqlRowsText } from "@powerloom/sql";
import { z } from "zod";
import type { Action } from "../models/Action";
import type { SqlDatabasesInput } from "../models/SqlDatabasesInput";
import { grantedSqlForm } from "../readSql/grantedSqlForm";
import { runGrantedSqlRead } from "../readSql/runGrantedSqlRead";
import { sqlConnectionInput } from "../readSql/sqlReadInputs";

const databasesInput = (connection: z.ZodType<string>) => z.object({ connection });

// A connection is per server (user decision 2026-10-22): this lists the databases its login can open, to pass as
// `database` to sql.describe and sql.query.
export const sqlDatabasesAction: Action<SqlDatabasesInput, Pick<SqlRowsText, "text">> = {
  name: "sql.databases",
  effect: "read",
  description: "List the databases a connection's login can open on its server (system databases left out), with their state. Pass one as `database` to sql_describe and sql_query, e.g. to read stage instead of dev.",
  input: databasesInput(sqlConnectionInput),
  sessionForm: (context) => grantedSqlForm(context, sqlDatabasesAction.description, databasesInput),
  run(context, input) {
    return runGrantedSqlRead(context, { connection: input.connection, tool: "sql_databases", request: "list databases", read: (reader, target) => reader.listDatabases(target) });
  },
};
