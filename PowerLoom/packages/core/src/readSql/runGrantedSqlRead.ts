import type { SqlRowsText } from "@powerloom/sql";
import type { ActionContext } from "../models/ActionContext";
import type { GrantedSqlRead } from "../models/GrantedSqlRead";
import type { Outcome } from "../models/Outcome";

const NOT_GRANTED = "SQL reading isn't granted here: it needs Read SQL or Local SQL switched on in the agent's Config, on a vault whose Settings have an enabled connection.";

// Every SQL reader goes through the caller's grant (user decision 2026-10-12), whoever calls it.
export async function runGrantedSqlRead(context: ActionContext, read: GrantedSqlRead): Promise<Outcome<Pick<SqlRowsText, "text">>> {
  return context.sql ? context.sql.read(read) : { ok: false, error: NOT_GRANTED };
}
