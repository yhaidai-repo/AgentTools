import type { RunSubscriptionShare } from "@agenttools/usage";
import type { RunListRow } from "@powerloom/core";
import { Pager } from "../components/Pager";
import { pagingOf } from "../lib/paging";
import { outcomeGroupOf } from "../lib/runOutcomes";
import type { ActionResult } from "../models/ActionResult";
import type { AgentColorSource } from "../models/AgentColorSource";
import type { RunHrefs } from "../models/RunHrefs";
import type { RunsListChange } from "../models/RunsListChange";
import { OutcomePills } from "./OutcomePills";
import { RerunForm } from "./RerunForm";
import { RunsTable } from "./RunsTable";

const PAGE_SIZES = [25, 50, 100];

interface RunsListProps {
  /** Every run of the app's filters, before the outcome filter: the pills count them. */
  rows: RunListRow[];
  /** The chosen outcome group's key; "" = all. */
  outcome: string;
  /** The page and size the address asks for. */
  paging: { page?: string; size?: string };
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
export function RunsList({ rows, outcome, paging, shares, palette, hrefs, rerunSelected, hrefOf }: RunsListProps) {
  const shown = rows.filter((row) => outcome === "" || outcomeGroupOf(row.run.outcome) === outcome);
  const { page, size, pages } = pagingOf(shown.length, paging, PAGE_SIZES);
  const pageRows = shown.slice((page - 1) * size, page * size);

  return (
    <>
      <OutcomePills rows={rows} outcome={outcome} hrefOf={(next) => hrefOf({ outcome: next })} />
      {shown.length === 0 ? <p className="quiet-line">No runs match in this period.</p> : <RerunForm action={rerunSelected}><RunsTable rows={pageRows} shares={shares} palette={palette} hrefs={hrefs} /></RerunForm>}
      {shown.length > size && <Pager page={page} size={size} sizes={PAGE_SIZES} pages={pages} total={shown.length} noun="runs" hrefOf={(change) => hrefOf({ outcome, page: change.page, size: change.size ?? size })} />}
    </>
  );
}
