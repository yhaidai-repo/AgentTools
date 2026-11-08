import type { CleanupStoreReport } from "@powerloom/core";
import { formatBytes } from "@powerloom/ui";

// One store of a cleanup report: what went (or would go) and, under it, the targets with their size and age.
export function CleanupStoreTargets({ store }: { store: CleanupStoreReport }) {
  const targets = store.targets ?? [];
  const counts = `${store.items} item(s) · ${formatBytes(store.bytes)}`;
  const summary = store.items === 0 && store.note ? store.note : [counts, store.note].filter(Boolean).join(" · ");

  if (targets.length === 0) {
    return <div className="cleanup-store"><strong>{store.store}</strong> <span>{summary}</span></div>;
  }

  return (
    <details className="cleanup-store" open>
      <summary><strong>{store.store}</strong> <span>{summary}</span></summary>
      <ul className="cleanup-targets">
        {targets.map((target, index) => (
          <li key={`${index}-${target.target}`}><code>{target.target}</code><span>{formatBytes(target.bytes)}{target.ageDays != null ? ` · ${target.ageDays} d` : ""}</span></li>
        ))}
        {(store.moreTargets ?? 0) > 0 && <li><span>and {store.moreTargets} more</span></li>}
      </ul>
    </details>
  );
}
