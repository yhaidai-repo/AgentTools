import type { AgentResult } from "@powerloom/core/src/models/AgentResult";
import type { PbiContextSize } from "@powerloom/core/src/models/PbiContextSize";
import type { PbiPageData } from "@powerloom/core/src/models/PbiPageData";
import type { PbiPageTab } from "@powerloom/core/src/models/PbiPageTab";
import type { ResultVersion } from "@powerloom/core/src/models/ResultVersion";
import type { SkillSummary } from "@powerloom/core/src/models/SkillSummary";
import { AutoRefresh } from "../../components/AutoRefresh";
import { Breadcrumbs } from "../../components/Breadcrumbs";
import { GRID_REFRESH_MS } from "../../lib/gridRefresh";
import type { AgentColorSource } from "../../models/AgentColorSource";
import type { PbiPageActions } from "../../models/PbiPageActions";
import type { PbiPageHrefs } from "../../models/PbiPageHrefs";
import type { PbiPageParts } from "../../models/PbiPageParts";
import { AdoTab } from "./AdoTab";
import { AgentsTab } from "./AgentsTab";
import { NotesTab } from "./NotesTab";
import { PbiHeader } from "./PbiHeader";
import { PbiTabs } from "./PbiTabs";

interface PbiPageViewProps {
  data: PbiPageData;
  tab: PbiPageTab;
  /** The page's `v` parameter: the result version chosen. */
  chosen: string | undefined;
  /** What New PBI couldn't save with the PBI it created (a repo, a file). */
  problem: string | undefined;
  hrefs: PbiPageHrefs;
  actions: PbiPageActions;
  parts: PbiPageParts;
  /** Every skill the skill folders hold. */
  skillCatalog: SkillSummary[];
  /** The agents with their labels and colours. */
  agents: AgentColorSource[];
  /** One result version's content, loaded only when it is shown. */
  loadResult: (kind: ResultVersion["kind"], id: string) => Promise<AgentResult | null>;
  loadContextSize: () => Promise<PbiContextSize>;
}

// One PBI's page in Management and in Flow: the header with everything at hand, then three tabs (user decision 2026-10-13;
// Agents first since 2026-10-18): what the agents made of the PBI, the PBI as Azure DevOps has it (Details without the
// integration), the user's own notes.
export function PbiPageView({ data, tab, chosen, problem, hrefs, actions, parts, skillCatalog, agents, loadResult, loadContextSize }: PbiPageViewProps) {
  const { detail } = data;
  const { adoId } = detail.pbi;

  return (
    <>
      <Breadcrumbs crumbs={hrefs.crumbs(adoId, detail.parent)} />
      {/* The Notes tab has no grid and is where the user types, so it isn't re-rendered under them. */}
      <AutoRefresh active={tab !== "notes"} intervalMs={GRID_REFRESH_MS} />
      {problem && <p className="create-problem">PBI-{adoId} was created, but: {problem} Fix it below.</p>}
      <PbiHeader data={data} hrefs={hrefs} actions={actions} parts={parts} agents={agents} loadContextSize={loadContextSize} />
      <PbiTabs pbiHref={hrefs.task.pbi(adoId)} active={tab} waiting={data.waiting} hasAdo={data.ado !== null} />
      {tab === "agents" && data.resultSets && <AgentsTab detail={detail} resultSets={data.resultSets} repoCatalog={data.repoCatalog} skillCatalog={skillCatalog} agents={agents} chosen={chosen} hrefs={hrefs} actions={actions} side={parts.agentsSide} loadResult={loadResult} />}
      {tab === "ado" && <AdoTab detail={detail} ado={data.ado} hrefs={hrefs} actions={actions} accept={parts.accept} />}
      {tab === "notes" && data.userNotes && <NotesTab adoId={adoId} notes={data.userNotes} action={actions.saveUserNotes} />}
    </>
  );
}
