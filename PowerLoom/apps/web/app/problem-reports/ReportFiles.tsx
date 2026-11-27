import { formatBytes } from "@/lib/format";
import type { ReceivedReportDetail } from "@/lib/problemReports";

// Each file downloads through the web app's route, which has PowerLoom send it as an attachment: it is never shown inline.
export function ReportFiles({ reportId, files }: { reportId: string; files: ReceivedReportDetail["files"] }) {
  if (files.length === 0) {
    return null;
  }

  return (
    <section className="panel settings-card">
      <div className="settings-body">
        <h3>Files</h3>
        <ul>
          {files.map((file) => (
            <li key={file.id}>
              <a href={`/problem-reports/${reportId}/files/${file.id}`} download>{file.name}</a> <small>{formatBytes(file.size)}</small>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
