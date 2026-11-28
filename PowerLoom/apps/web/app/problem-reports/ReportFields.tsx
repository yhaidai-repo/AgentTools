import type { ReactNode } from "react";
import { LocalTime } from "@/components/LocalTime";
import type { ReceivedReportDetail } from "@/lib/problemReports";

type Fields = NonNullable<ReceivedReportDetail["report"]>;

// The sender's report as plain text: it is outside content, so every value is a text node or a <pre>, never HTML.
export function ReportFields({ report }: { report: Fields }) {
  return (
    <section className="panel settings-card">
      <div className="settings-body">
        <Field label="Title" value={report.title} />
        <Field label="Vault" value={report.vault} />
        <Field label="Actor" value={report.actor} />
        <Field label="Kind" value={report.kind} />
        <Field label="Component" value={report.component} />
        <Field label="Severity" value={report.severity} />
        <Field label="Frequency" value={report.frequency} />
        <Field label="What I did" value={report.whatIDid} />
        <Field label="Expected" value={report.expected} />
        <Field label="Actual" value={report.actual} />
        <Field label="Steps" value={report.steps.map((step, index) => `${index + 1}. ${step}`).join("\n")} />
        <Field label="Workaround" value={report.workaround ?? ""} />
        <Field label="Build and migration" value={report.buildMigration} />
        <Field label="Built at" value={<LocalTime date={report.builtAt} />} />
        <Field label="Diagnostics" value={JSON.stringify(report.diagnostics, null, 2) ?? ""} />
      </div>
    </section>
  );
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  if (value === "") {
    return null;
  }

  return (
    <div className="field">
      <span>{label}</span>
      <pre className="plain-text">{value}</pre>
    </div>
  );
}
