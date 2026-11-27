import Link from "next/link";
import { TimeAgo } from "@/components/TimeAgo";
import { loadReceivedReports } from "@/lib/problemReports";
import { orderReports, REPORT_STATUSES, statusOf } from "@/lib/problemReportStatuses";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ status?: string }>;

// The problem reports PowerLoom received by mail: proposed and received ones (waiting for you) first, the newest first.
export default async function ProblemReportsPage({ searchParams }: { searchParams: SearchParams }) {
  const status = statusOf((await searchParams).status);
  const reports = orderReports(await loadReceivedReports(status));

  return (
    <>
      <div className="page-head">
        <h1>Problem reports</h1>
      </div>
      <nav className="pill-switch" aria-label="Status">
        <Link href="/problem-reports" className={status ? undefined : "on"}>All</Link>
        {REPORT_STATUSES.map((name) => (
          <Link key={name} href={`/problem-reports?status=${name}`} className={status === name ? "on" : undefined}>{name}</Link>
        ))}
      </nav>
      <div className="panel">
        {reports.length === 0 ? <p className="empty">No problem reports.</p> : (
          <table className="data-table">
            <thead>
              <tr><th>Report</th><th>Title</th><th>Sender</th><th>Status</th><th className="num">Received</th></tr>
            </thead>
            <tbody>
              {reports.map((report) => (
                <tr key={report.id}>
                  <td><Link href={`/problem-reports/${report.id}`} className="id">{report.reference}</Link></td>
                  <td className="title"><Link href={`/problem-reports/${report.id}`} className="row-title">{report.title}</Link></td>
                  <td>{report.sender}</td>
                  <td>{report.status}</td>
                  <td className="num"><TimeAgo date={report.receivedAt} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
