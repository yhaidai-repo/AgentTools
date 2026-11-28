import { TimeAgo, formatBytes } from "@powerloom/ui";
import type { CleanupReport } from "@/lib/cleanupLastRun";

const STARTED_BY: Record<NonNullable<CleanupReport["trigger"]>, string> = {
  schedule: "by schedule",
  manual: "by Run now",
  "storage-limit": "by storage limit",
};

// The cleanup card's last run in one line (user, 2026-11-28: it was a dashboard panel of its own, beside these settings'
// page): when, what went or would go, what started it, and how many stores failed.
export function CleanupLastRun({ report }: { report: CleanupReport | null }) {
  if (!report) {
    return <span className="settings-note">No cleanup has run yet.</span>;
  }

  return (
    <span className="settings-note">
      Last run <TimeAgo date={new Date(report.ranAt)} />: {outcomeOf(report)}
      {report.errors.length > 0 && <span className="text-error"> · {report.errors.length === 1 ? "1 error" : `${report.errors.length} errors`}</span>}
    </span>
  );
}

function outcomeOf(report: CleanupReport): string {
  const items = report.items ?? 0;
  const outcome = `${items === 1 ? "1 item" : `${items} items`}, ${formatBytes(report.bytes ?? 0)} ${report.dryRun ? "would go" : "freed"}`;

  return report.trigger ? `${outcome}, ${STARTED_BY[report.trigger]}` : outcome;
}
