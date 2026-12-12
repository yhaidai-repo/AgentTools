import type { TestReport } from "@powerloom/core/src/models/autotest/TestReport";
import type { ItemDetail } from "@powerloom/core/src/models/ItemDetail";
import { renderTestReport } from "@powerloom/core/src/autotest/renderTestReport";
import { MarkdownBlock } from "../components/MarkdownBlock";
import { recordingCellOf } from "../lib/recordingCell";
import type { TaskHrefs } from "../models/TaskHrefs";

type ItemRow = ItemDetail["item"];

interface TestReportData {
  report?: TestReport;
  next?: { taskIds?: string[] };
}

// The Autotest agent's report (TR): analysis, plan and, later, verdicts. A report with its data is rendered again here so
// the Recording cell links its files; the stored body (what the agents read) names them only. An older report shows its body.
export function TestReportContent(item: ItemRow, _data: unknown, _editable: boolean, hrefs: TaskHrefs) {
  const { report, next } = (item.data ?? {}) as TestReportData;

  if (report) {
    return <MarkdownBlock text={renderTestReport(report, next?.taskIds ?? [], { recordingCell: (result) => recordingCellOf(result, item.createdByRun, hrefs) })} />;
  }

  return item.body ? <MarkdownBlock text={item.body} /> : <p className="muted">–</p>;
}
