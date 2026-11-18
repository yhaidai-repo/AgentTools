import type { ResultEvidence, runResult } from "@powerloom/db";
import { MarkdownBlock } from "../components/MarkdownBlock";
import { MarkdownInline } from "../components/MarkdownInline";
import { resultParts } from "../lib/resultParts";

type RunResultRow = typeof runResult.$inferSelect;

// What one run wrote with write_result: the first block of its body (Markdown, its summary) at once, and under Details the
// rest of the body (logs, the acceptance table), the evidence behind it and the structured data its prompt asked for,
// which repeats the body in the agent's own shape (user decision 2026-11-17: a result reads short first).
export function RunResultBody({ row }: { row: RunResultRow }) {
  const { summary, details } = resultParts(row.body);
  const evidence = row.evidence ?? [];

  return (
    <>
      <MarkdownBlock text={summary} />
      {(details !== "" || evidence.length > 0 || row.data) && (
        <details className="fold-panel run-result-details">
          <summary><span className="fold-mark" aria-hidden="true">›</span>Details</summary>
          {details !== "" && <MarkdownBlock text={details} />}
          <h3>Evidence</h3>
          <EvidenceList evidence={evidence} />
          {row.data && <DataFold data={row.data} />}
        </details>
      )}
    </>
  );
}

function EvidenceList({ evidence }: { evidence: ResultEvidence[] }) {
  if (evidence.length === 0) {
    return <p className="muted">None.</p>;
  }

  return (
    <ul className="run-result-evidence">
      {evidence.map((entry, index) => (
        <li key={index}>
          <span className="mono">{entry.ref}</span>
          <span><MarkdownInline text={entry.note} /></span>
          {entry.quote && <blockquote>{entry.quote}</blockquote>}
        </li>
      ))}
    </ul>
  );
}

function DataFold({ data }: { data: object }) {
  return (
    <details className="fold-panel run-result-data">
      <summary><span className="fold-mark" aria-hidden="true">›</span>Data</summary>
      <pre>{JSON.stringify(data, null, 2)}</pre>
    </details>
  );
}
