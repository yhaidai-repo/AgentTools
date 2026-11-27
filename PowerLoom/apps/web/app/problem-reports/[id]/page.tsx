import Link from "next/link";
import { notFound } from "next/navigation";
import { loadReceivedReport } from "@/lib/problemReports";
import { ProposalForm } from "../ProposalForm";
import { ReportFields } from "../ReportFields";
import { ReportFiles } from "../ReportFiles";

export const dynamic = "force-dynamic";

// One received report: what the sender wrote (plain text), its files, why it was refused, and the proposal to approve.
export default async function ProblemReportPage({ params }: { params: Promise<{ id: string }> }) {
  const report = await loadReceivedReport((await params).id);

  if (!report) {
    notFound();
  }

  return (
    <>
      <div className="page-head">
        <h1>{report.reference}</h1>
        <Link href="/problem-reports">All problem reports</Link>
      </div>
      <p className="hint">From {report.sender}, status <strong>{report.status}</strong>. Subject: <span className="plain-text">{report.subject}</span></p>
      {report.reason && <p className="text-warn">Refused: <span className="plain-text">{report.reason}</span></p>}
      {report.report && <ReportFields report={report.report} />}
      <ReportFiles reportId={report.id} files={report.files} />
      {report.status !== "refused" && <ProposalForm report={report} />}
    </>
  );
}
