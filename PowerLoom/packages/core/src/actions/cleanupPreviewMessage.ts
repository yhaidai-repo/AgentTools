import type { CleanupReport } from "../models/CleanupReport";

// The preview in one line: how many artefacts would go, how big, and that nothing was deleted.
export function cleanupPreviewMessage(report: CleanupReport): string {
  const items = report.stores.reduce((sum, store) => sum + store.items, 0);
  const bytes = report.stores.reduce((sum, store) => sum + store.bytes, 0);

  return `Preview: ${items} item(s), ${bytes} bytes would go in a cleanup now. Nothing was deleted.`;
}
