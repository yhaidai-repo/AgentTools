import type { CleanupArea } from "../models/CleanupArea";
import type { CleanupAreaSize } from "../models/CleanupAreaSize";
import type { StoreSize } from "../models/StoreSize";

// The cleanup areas in the order the card lists them. The colours are app series slots: an empty area drops out of the
// donut, so any two slices can touch, and the card's rows name each colour for readers who can't tell two apart.
export const CLEANUP_AREAS: CleanupArea[] = [
  { id: "backlog", label: "Backlog notes", color: "var(--series-1)", stores: ["closed-pbis"], periods: [{ field: "closedPbiDays", sentence: "Closed PBI folders move to the trash after" }] },
  { id: "trash", label: "Trash", color: "var(--series-2)", stores: ["trash"], periods: [{ field: "trashDays", sentence: "Trashed files are deleted for good after" }] },
  { id: "failed-imports", label: "Failed imports", color: "var(--series-7)", stores: ["failed-imports"], periods: [{ field: "failedImportDays", sentence: "Unusable import files are deleted after" }] },
  {
    id: "run-traces",
    label: "Run traces",
    color: "var(--series-4)",
    stores: ["run-events", "failed-run-events"],
    periods: [
      { field: "runEventDays", sentence: "Tool traces of successful runs are deleted after" },
      { field: "failedRunEventDays", sentence: "a failed run's after", atLeast: "runEventDays", canAlwaysBeNever: true },
    ],
    logPeriods: [{ field: "unattributedRunEventDays", sentence: "a run no vault owns after" }],
  },
  {
    id: "activity-logs",
    label: "Activity logs",
    color: "var(--series-10)",
    stores: ["tool-call-log", "outside-reads-log", "failure-reports", "run-tool-calls"],
    periods: [],
    logPeriods: [
      { field: "toolCallRetentionDays", sentence: "The tool call log is deleted after" },
      { field: "dataAccessRetentionDays", sentence: "outside reads and failure reports after" },
    ],
  },
  {
    id: "browser-recordings",
    label: "Browser recordings",
    color: "var(--series-5)",
    stores: ["browser-artefacts"],
    periods: [
      { field: "browserArtefactDays", sentence: "Recordings are deleted after" },
      { field: "failedRunBrowserArtefactDays", sentence: "a failed run's after", atLeast: "browserArtefactDays" },
    ],
  },
  {
    id: "sql",
    label: "SQL snapshots and backups",
    color: "var(--series-3)",
    stores: ["sql-snapshots", "sql-backups"],
    periods: [
      { field: "sqlSnapshotDays", sentence: "Snapshot exports are deleted after" },
      { field: "sqlAutoBackupDays", sentence: "automatic backups after" },
    ],
  },
  { id: "problem-reports", label: "Received problem reports", color: "var(--series-8)", stores: ["received-problem-reports"], periods: [{ field: "receivedReportDays", sentence: "Answered, dismissed and refused reports are deleted after" }] },
];

export function areaLabelOf(store: string): string {
  return CLEANUP_AREAS.find((area) => area.stores.includes(store))?.label ?? store;
}

// Null when none of the area's stores was measured.
export function areaSizeOf(area: CleanupArea, sizes: StoreSize[]): CleanupAreaSize | null {
  const measured = sizes.filter((size) => area.stores.includes(size.store));

  if (measured.length === 0) {
    return null;
  }

  const notes = measured.flatMap((size) => (size.note ? [size.note] : []));

  return { bytes: measured.reduce((sum, size) => sum + size.bytes, 0), notes: [...new Set(notes)] };
}

export function shareText(bytes: number, totalBytes: number): string {
  if (bytes <= 0 || totalBytes <= 0) {
    return "0%";
  }

  const share = bytes / totalBytes;

  return share < 0.01 ? "<1%" : `${Math.round(share * 100)}%`;
}
