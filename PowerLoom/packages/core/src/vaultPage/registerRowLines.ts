import type { RegisterRow } from "../models/RegisterRow";
import type { RowsPage } from "../models/RowsPage";
import type { VaultRegisterRows } from "../models/VaultRegisterRows";

const EVERY_ROW: RowsPage = { offset: 0, limit: Number.MAX_SAFE_INTEGER };

/** The records as a run reads them: one line each, id, status, title, the register note (what register_close takes as path) and the date. */
export function registerRowLines({ www, issues, questions, facts }: VaultRegisterRows, page: RowsPage = EVERY_ROW): string {
  const rows = [www, issues, questions, facts].flat();
  const shown = rows.slice(page.offset, page.offset + page.limit);
  const rest = rows.length - page.offset - shown.length;

  if (shown.length === 0) {
    return page.offset === 0 ? "The register has no records." : "No more records.";
  }

  return shown.map(rowLine).join("\n") + (rest > 0 ? `\n… ${rest} more; call again with offset ${page.offset + shown.length}.` : "");
}

function rowLine(row: RegisterRow): string {
  return `- ${row.id} (${row.status}): ${row.title} · ${row.path}${row.date ? ` · ${row.date}` : ""}`;
}
