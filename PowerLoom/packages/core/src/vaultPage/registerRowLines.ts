import type { VaultRegisterRows } from "../models/VaultRegisterRows";

/** The records as a run reads them: one line each, id, status and title. */
export function registerRowLines({ www, issues, questions, facts }: VaultRegisterRows): string {
  const lines = [www, issues, questions, facts].flat().map((row) => `- ${row.id} (${row.status}): ${row.title}`);

  return lines.join("\n") || "The register has no records.";
}
