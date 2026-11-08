import type { SqlExecution } from "./SqlExecution";
import type { SqlFailure } from "./SqlFailure";

// A script's outcome, or why it didn't run: an answer for the agent, never thrown. A failure has the reader's fields
// (`refused` = a guard said no before anything ran, `denied` = the server refused the login); a script that started
// and failed was rolled back whole, which its message says.
export type SqlExecuteAnswer = { ok: true; execution: SqlExecution } | SqlFailure;
