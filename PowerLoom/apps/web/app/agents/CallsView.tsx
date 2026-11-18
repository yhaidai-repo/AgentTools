import type { AgentColorSource } from "@powerloom/ui";
import { Pager } from "@/components/Pager";
import { Panel } from "@/components/Panel";
import { agentsUrl } from "@/lib/agentsUrl";
import { getDb } from "@/lib/db";
import { ALL_AGENTS, loadDataAccess, loadFailureReportGroups, loadToolFailureCounts } from "@/lib/toolUsage";
import { CallRows } from "./CallRows";
import { ReportedProblems } from "./ReportedProblems";
import { ToolFailures } from "./ToolFailures";

const CALL_PAGE_SIZES = [50, 100];
const FAILING_TOOLS_SHOWN = 15;

interface CallsViewProps {
  vault: string;
  since: Date;
  agent: string;
  palette: AgentColorSource[];
  page: string | undefined;
  size: string | undefined;
  keep: Record<string, string>;
}

// The Tools tab's Calls view: every call of the period, a line opening its request, the tools whose calls failed most, then the failures agents reported.
export async function CallsView({ vault, since, agent, palette, page, size, keep }: CallsViewProps) {
  const db = getDb();
  const calls = await loadDataAccess(db, vault, since, agent);
  const pageSize = CALL_PAGE_SIZES.includes(Number(size)) ? Number(size) : CALL_PAGE_SIZES[0];
  const pages = Math.max(Math.ceil(calls.length / pageSize), 1);
  const current = Math.min(Math.max(Number(page) || 1, 1), pages);

  return (
    <>
      <Panel title={<span>Calls <small>newest first · a line opens the request as sent</small></span>} aside={<small>{calls.length}</small>}>
        <CallRows rows={calls.slice((current - 1) * pageSize, current * pageSize)} palette={palette} />
        {calls.length > pageSize && <Pager page={current} size={pageSize} sizes={CALL_PAGE_SIZES} pages={pages} total={calls.length} noun="calls" hrefOf={(change) => agentsUrl({ ...keep, page: change.page, size: change.size ?? pageSize })} />}
      </Panel>
      <ToolFailures rows={await loadToolFailureCounts(db, { vault, since, agent: agent === ALL_AGENTS ? undefined : agent }, FAILING_TOOLS_SHOWN, true)} />
      <ReportedProblems groups={await loadFailureReportGroups(db, vault, since, agent)} palette={palette} />
    </>
  );
}
