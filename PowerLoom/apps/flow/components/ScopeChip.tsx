import Link from "next/link";

// The scope a list is narrowed to (a flow or an execution), with a link that removes it.
export function ScopeChip({ kind, label, clearHref }: { kind: string; label: string; clearHref: string }) {
  return (
    <span className="chip scope-chip">
      <span className="faint">{kind}</span>
      <b>{label}</b>
      <Link href={clearHref} className="scope-clear" aria-label={`Remove the ${kind} filter`} title={`Remove the ${kind} filter`}>×</Link>
    </span>
  );
}
