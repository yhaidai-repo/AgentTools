import type { AgentResult } from "@powerloom/core/src/models/AgentResult";
import type { ResultVersion } from "@powerloom/core/src/models/ResultVersion";
import { versionKey } from "@powerloom/core/src/results/resultLinks";
import type { ItemPageData } from "../models/ItemPageData";
import type { TaskHrefs } from "../models/TaskHrefs";
import { ResultBlock } from "../results/ResultBlock";

interface TaskResultSetsProps {
  page: ItemPageData;
  /** The page's `v` parameter. */
  chosen: string | undefined;
  hrefs: TaskHrefs;
  loadResult: (kind: ResultVersion["kind"], id: string) => Promise<AgentResult | null>;
}

// What this task's runs wrote, one block per result with its versions behind a picker (user decision 2026-10-21):
// its runs' results, research results and test reports answering it, the refinement or design versions and the
// estimates of its runs.
export function TaskResultSets({ page, chosen, hrefs, loadResult }: TaskResultSetsProps) {
  const { detail, resultSets } = page;
  const { item } = detail;

  if (resultSets.length === 0) {
    return isAwaitingResult(detail) ? <p className="muted">No result yet.</p> : null;
  }

  const hrefOf = (version: ResultVersion) => `${hrefs.task(item)}?v=${encodeURIComponent(versionKey(version))}`;

  return (
    <>
      {resultSets.map((set) => (
        <section key={set.key} className="card result-section">
          <h2>{set.title}</h2>
          <ResultBlock set={set} chosen={chosen} hrefOf={hrefOf} hrefs={hrefs} loadResult={loadResult} withQuestion={false} />
        </section>
      ))}
    </>
  );
}

// A research or test task answers with result items; until one exists (and without a goal's resolution) it has none.
function isAwaitingResult(detail: ItemPageData["detail"]): boolean {
  return (detail.item.kind === "research" || detail.item.kind === "test") && !detail.item.resolution;
}
