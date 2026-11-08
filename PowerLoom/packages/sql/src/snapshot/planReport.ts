import type { SnapshotPlan } from "./models/SnapshotPlan";
import type { TablePlan } from "./models/TablePlan";

// The dry run as Markdown: the verdict first, then the problems, then every table that has rows in the snapshot.
export function planReport(plan: SnapshotPlan): string {
  const withRows = plan.tables.filter((table) => table.rule.mode !== "none");
  const errors = plan.problems.filter((problem) => problem.level === "error");

  return [
    `# Snapshot plan: ${plan.name}`,
    `${errors.length === 0 ? "Ready to export." : `Blocked: ${errors.length} error(s).`} ${withRows.length} of ${plan.tables.length} tables have rows (about ${total(withRows, "keptRows")} of ${total(withRows, "sourceRows")}); the other ${plan.tables.length - withRows.length} are schema only.`,
    problemSection(plan),
    tableSection(withRows),
  ].filter((section) => section.length > 0).join("\n\n");
}

function problemSection(plan: SnapshotPlan): string {
  if (plan.problems.length === 0) {
    return "";
  }

  const ordered = [...plan.problems].sort((left, right) => Number(right.level === "error") - Number(left.level === "error"));

  return ["## Problems", ...ordered.map((problem) => `- ${problem.level}: ${problem.message}`)].join("\n");
}

function tableSection(tables: TablePlan[]): string {
  const rows = tables.map((table) => `| ${table.table} | ${table.rule.mode} | ${table.sourceRows} | ${table.keptRows ?? "?"} | ${table.scrubbed.join(", ")} |`);

  return ["## Tables with rows", "| table | rows | source (approx) | kept | scrubbed |", "| --- | --- | --- | --- | --- |", ...rows].join("\n");
}

function total(tables: TablePlan[], field: "keptRows" | "sourceRows"): number {
  return tables.reduce((sum, table) => sum + (table[field] ?? 0), 0);
}
