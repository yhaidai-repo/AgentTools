import { executableText } from "./readOnlyStatement";

// PowerLoom owns the transaction: the whole script commits together, or is rolled back on an error or a dry run. A
// statement that ends or splits it would save changes a rollback can't take back.
const TRANSACTION_CONTROL = /\b(?:COMMIT|ROLLBACK)\b|\bBEGIN\s+(?:TRAN|TRANSACTION|DISTRIBUTED)\b|\bSAVE\s+TRAN(?:SACTION)?\b/i;

// Ways to write to another server or to the PC itself from a local one: the data sources a query opens by name, the
// linked server procedures, a remote EXEC … AT, a four-part name through a linked server. Quoted text is blanked before
// the check, so a dynamic SQL string isn't looked into: the local server's own permissions and linked servers are the
// last line.
const OUTSIDE_REACH = /\b(?:OPENROWSET|OPENQUERY|OPENDATASOURCE|XP_CMDSHELL|SP_ADDLINKEDSERVER|SP_ADDLINKEDSRVLOGIN|SP_ADDSERVER|SP_SERVEROPTION)\b|\bEXEC(?:UTE)?\s*\(\s*\)\s*AT\b/i;
const PART = "(?:[\\w@#$]+| )";
const FOUR_PART_NAME = new RegExp(`${PART}\\.${PART}?\\.${PART}?\\.${PART}`);

// Why one batch may not run, or null. The server judges the statements themselves; this only keeps a script inside
// PowerLoom's transaction and on the local server.
export function writeBatchProblem(batch: string): string | null {
  const code = executableText(batch);

  if (code === null) {
    return "Malformed SQL: close every string, quoted identifier and block comment, and remove unmatched comment endings.";
  }

  if (TRANSACTION_CONTROL.test(code)) {
    return "PowerLoom runs the whole script in one transaction (rolled back on an error and on a dry run): remove BEGIN TRAN, COMMIT, ROLLBACK and SAVE TRAN.";
  }

  if (OUTSIDE_REACH.test(code) || FOUR_PART_NAME.test(code)) {
    return "Local SQL stays on the local server: OPENROWSET, OPENQUERY, OPENDATASOURCE, xp_cmdshell, linked server setup, EXEC … AT and four-part names through a linked server are refused.";
  }

  return null;
}
