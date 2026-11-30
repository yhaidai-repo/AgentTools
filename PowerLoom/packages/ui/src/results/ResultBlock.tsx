import type { AgentResult } from "@powerloom/core/src/models/AgentResult";
import type { ResultSet } from "@powerloom/core/src/models/ResultSet";
import type { ResultVersion } from "@powerloom/core/src/models/ResultVersion";
import { chosenVersion } from "@powerloom/core/src/results/resultLinks";
import { Folded } from "../components/Folded";
import type { AgentColorSource } from "../models/AgentColorSource";
import type { TaskHrefs } from "../models/TaskHrefs";
import { ResultBody } from "./ResultBody";
import { ResultMeta } from "./ResultMeta";
import { ResultVersionPicker } from "./ResultVersionPicker";

interface ResultBlockProps {
  set: ResultSet;
  /** The page's `v` parameter. */
  chosen: string | undefined;
  /** Where picking a version goes: this page with its `v`. */
  hrefOf: (version: ResultVersion) => string;
  hrefs: TaskHrefs;
  /** One version's content, loaded only when it is shown; null when it is no longer stored. */
  loadResult: (kind: ResultVersion["kind"], id: string) => Promise<AgentResult | null>;
  /** False on the task's own page, which shows the research question already. */
  withQuestion?: boolean;
  /** True when the page picks the version another way (the execution page's run tabs). */
  hidePicker?: boolean;
  /** The agents with their labels: who wrote a version is named by its label, not its id. */
  agents?: readonly AgentColorSource[];
}

// One result under its task (user decision 2026-10-21): the chosen version (the latest by default) and who wrote it,
// the other versions one click away, long content folded, and the version's full page.
export async function ResultBlock({ set, chosen, hrefOf, hrefs, loadResult, withQuestion = true, hidePicker = false, agents = [] }: ResultBlockProps) {
  const version = chosenVersion(set.versions, chosen ?? set.preferred);

  if (!version) {
    return set.empty ? <p className="empty">{set.empty}</p> : null;
  }

  const result = await loadResult(version.kind, version.id);

  return (
    <div className="result-block">
      <ResultMeta version={version} hrefs={hrefs} agents={agents} />
      {!hidePicker && <ResultVersionPicker versions={set.versions} chosen={version} hrefOf={hrefOf} />}
      {result ? <Folded><ResultBody result={result} hrefs={hrefs} withQuestion={withQuestion} /></Folded> : <p className="muted">This version is no longer stored.</p>}
    </div>
  );
}
