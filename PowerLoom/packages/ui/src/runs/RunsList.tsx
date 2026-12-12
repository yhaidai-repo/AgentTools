import type { RunSubscriptionShare } from "@agenttools/usage";
import type { RunsListPage } from "@powerloom/core";
import { RUN_PAGE_SIZES } from "@powerloom/core/src/agentRuns/runPageSizes";
import { Pager } from "../components/Pager";
import type { ActionResult } from "../models/ActionResult";
import type { AgentColorSource } from "../models/AgentColorSource";
import type { RunHrefs } from "../models/RunHrefs";
import type { RunsListChange } from "../models/RunsListChange";
import { OutcomePills } from "./OutcomePills";
import { RerunForm } from "./RerunForm";
import { RunsTable } from "./RunsTable";

interface RunsListProps {
  /** The page of the app's runs in the chosen outcome group, with the pills' counts (the app's loadRunList). */
  list: RunsListPage;
  /** The chosen outcome group's key; "" = all. */
  outcome: string;
  shares: Map<string, RunSubscriptionShare[]>;
  palette: AgentColorSource[];
  hrefs: RunHrefs;
  /** The app's "Continue selected" action. */
  rerunSelected: (previous: ActionResult | null, form: FormData) => Promise<ActionResult>;
  /** The app's address for another outcome, page or size; it keeps its own filters. */
  hrefOf: (change: RunsListChange) => string;
}

// The runs list every app shows (KI-025: one shared page, not a copy per app): the outcome pills with their counts, the
// runs table with Continue for the ticked rows, and the pager. The app puts its own filters above it.
export function RunsList({ list, outcome, shares, palette, hrefs, rerunSelected, hrefOf }: RunsListProps) {
  const { rows, counts, total, page, size, pages } = list;

  return (
    <>
      <OutcomePills counts={counts} outcome={outcome} hrefOf={(next) => hrefOf({ outcome: next })} />
      {total === 0 ? <p className="quiet-line">No runs match in this period.</p> : <RerunForm action={rerunSelected}><RunsTable rows={rows} shares={shares} palette={palette} hrefs={hrefs} /></RerunForm>}
      {total > size && <Pager page={page} size={size} sizes={RUN_PAGE_SIZES} pages={pages} total={total} noun="runs" hrefOf={(change) => hrefOf({ outcome, page: change.page, size: change.size ?? size })} />}
    </>
  );
}
