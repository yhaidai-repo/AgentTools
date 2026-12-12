import { workItemUrl } from "@powerloom/core/src/adoLinks";
import type { PbiContextSize } from "@powerloom/core/src/models/PbiContextSize";
import type { PbiPageData } from "@powerloom/core/src/models/PbiPageData";
import type { PbiStarter } from "@powerloom/core/src/models/PbiStarter";
import { canContinuePbi } from "@powerloom/core/src/pbiPage/canContinuePbi";
import type { PbiDetail } from "@powerloom/core/src/pbiPage/pbiDetail";
import { sprintName } from "@powerloom/core/src/sprints/sprintName";
import { isOpen } from "@powerloom/core/src/tasks/items";
import { Suspense } from "react";
import { AdoTag } from "../../components/AdoTag";
import { HrefLink } from "../../components/HrefLink";
import { RunningStrip } from "../../components/RunningStrip";
import { InFlowTags } from "../../components/TaskTags";
import { TimeAgo } from "../../components/TimeAgo";
import { WorkEffortStats } from "../../components/work/WorkEffortStats";
import { WorkFact } from "../../components/work/WorkFact";
import { WorkHeader } from "../../components/work/WorkHeader";
import { WorkStat } from "../../components/work/WorkStat";
import { agentLabelOf } from "../../lib/agentLabel";
import { personName } from "../../lib/personName";
import { pbiWorkStatus } from "../../lib/workStatus";
import type { AgentColorSource } from "../../models/AgentColorSource";
import type { PbiPageActions } from "../../models/PbiPageActions";
import type { PbiPageHrefs } from "../../models/PbiPageHrefs";
import type { PbiPageParts } from "../../models/PbiPageParts";
import { PlannedDates } from "../../schedule/PlannedDates";
import { TypeTag } from "../TypeTag";
import { ContextSize } from "./ContextSize";
import { MoreActions } from "./MoreActions";
import { PipelineMetro } from "./PipelineMetro";
import { PreparePbiButton } from "./PreparePbiButton";

interface PbiHeaderProps {
  data: PbiPageData;
  hrefs: PbiPageHrefs;
  actions: PbiPageActions;
  parts: PbiPageParts;
  agents: AgentColorSource[];
  loadContextSize: () => Promise<PbiContextSize>;
}

// Everything about the PBI at hand (user request 2026-10-18): what it is, one primary action, its facts, five numbers,
// the agent running now, and its way through the pipeline.
export function PbiHeader({ data, hrefs, actions, parts, agents, loadContextSize }: PbiHeaderProps) {
  const { detail, stations, changedAt, ado } = data;
  const { pbi } = detail;
  const running = detail.runs.find((run) => run.outcome === "running") ?? null;
  const hasAdo = ado !== null;

  return (
    <WorkHeader
      watch={parts.watch}
      id={pbi.adoId}
      kind={<TypeTag type={pbi.type} bugSource={detail.bug?.source ?? null} />}
      status={pbiWorkStatus(pbi.pipelineStatus)}
      marks={<><AdoTag url={workItemUrl(ado, pbi)} /><InFlowTags executionIds={pbi.flowExecutions} executionHref={hrefs.task.execution} /></>}
      title={pbi.title}
      actions={<Actions detail={detail} hasAdo={hasAdo} actions={actions} parts={parts} />}
      facts={{
        context: detail.createdBy && <StartedBy starter={detail.createdBy} hrefs={hrefs} />,
        own: <OwnFacts detail={detail} hasAdo={hasAdo} hrefs={hrefs} loadContextSize={loadContextSize} />,
        time: <TimeFacts detail={detail} changedAt={changedAt} hrefs={hrefs} />,
      }}
      stats={<Stats detail={detail} />}
      notes={<PlannedDates plan={detail.planned} />}
      live={running && <RunningStrip run={running} agentLabel={agentLabelOf(agents, running.stage)} itemHref={running.itemId ? hrefs.task.task({ id: running.itemId, pbiId: pbi.adoId }) : null} runHref={hrefs.task.run(running.id)} />}
      track={<PipelineMetro stations={stations} status={pbi.pipelineStatus} running={running !== null} />}
    />
  );
}

function Actions({ detail, hasAdo, actions, parts }: { detail: PbiDetail; hasAdo: boolean; actions: PbiPageActions; parts: PbiPageParts }) {
  const { pbi } = detail;

  return (
    <>
      {canContinuePbi(detail) && parts.continueAction}
      <PreparePbiButton adoId={pbi.adoId} prepare={actions.prepare} plan={actions.plan} />
      <MoreActions adoId={pbi.adoId} closedByUser={pbi.closedByUser} isClosed={pbi.pipelineStatus === "closed"} hasAdo={hasAdo} actions={actions} />
    </>
  );
}

function StartedBy({ starter, hrefs }: { starter: PbiStarter; hrefs: PbiPageHrefs }) {
  return (
    <WorkFact label="Started by">
      {starter.runId === null ? starter.label : <HrefLink href={hrefs.task.run(starter.runId)}>{starter.label}</HrefLink>}
    </WorkFact>
  );
}

// The PBI's facts on one line: links are the dotted ones.
function OwnFacts({ detail, hasAdo, hrefs, loadContextSize }: { detail: PbiDetail; hasAdo: boolean; hrefs: PbiPageHrefs; loadContextSize: () => Promise<PbiContextSize> }) {
  const { pbi } = detail;

  return (
    <>
      {hasAdo && pbi.source === "ado" && <WorkFact label="ADO">{pbi.adoState}</WorkFact>}
      {pbi.iterationPath && <WorkFact label="Sprint"><span className="mono">{sprintName(pbi.iterationPath)}</span></WorkFact>}
      {pbi.priority !== null && <WorkFact label="Priority"><span className="mono">P{pbi.priority}</span></WorkFact>}
      {pbi.assignedTo && <WorkFact label="Assigned"><span title={pbi.assignedTo}>{personName(pbi.assignedTo)}</span></WorkFact>}
      {detail.repos.length > 0 && <WorkFact label="Repo">{detail.repos.map((repo) => repo.name).join(", ")}</WorkFact>}
      {detail.parent && <WorkFact label="Child of"><HrefLink href={hrefs.task.pbi(detail.parent.adoId)}>PBI-{detail.parent.adoId}</HrefLink></WorkFact>}
      <Suspense fallback={<span className="chip">agent context ≈ …</span>}>
        <ContextSize load={loadContextSize} />
      </Suspense>
    </>
  );
}

function TimeFacts({ detail, changedAt, hrefs }: { detail: PbiDetail; changedAt: Date; hrefs: PbiPageHrefs }) {
  return (
    <>
      <WorkFact label="Updated"><span className="mono"><TimeAgo date={changedAt} /></span></WorkFact>
      <NoteFact pbi={detail.pbi} hrefs={hrefs} />
    </>
  );
}

function NoteFact({ pbi, hrefs }: { pbi: PbiDetail["pbi"]; hrefs: PbiPageHrefs }) {
  if (!pbi.vaultPath) {
    return <span className="text-faint">no note yet: Start writes it</span>;
  }

  const href = hrefs.task.note(pbi.vault, pbi.vaultPath);

  return <span className="fact-link">{href ? <a href={href}>Vault note</a> : <span>Vault note ({pbi.vaultPath})</span>}</span>;
}

// Waiting on you breathes amber; blockers are the open items and unmerged drafts that hold the agents.
function Stats({ detail }: { detail: PbiDetail }) {
  const open = detail.items.filter((item) => isOpen(item) && item.kind !== "finding");
  const forYou = open.filter((item) => item.assignee === "human").length;
  const blockers = open.length + detail.drafts.filter((draft) => ["pending", "created", "appended"].includes(draft.status)).length;
  const estimate = estimateOf(detail);

  return (
    <>
      <WorkStat label="Waiting on you" value={String(forYou)} note={blockersNote(blockers)} tone={forYou > 0 ? "warn" : undefined} />
      <WorkStat label="Estimate" value={estimate ? `~${estimate.hours} h` : "–"} note={estimate ? `human${estimate.agentHours === null ? "" : ` · ~${estimate.agentHours} h agent`}` : undefined} />
      <WorkEffortStats totals={{ ...detail.usage, runs: detail.runs.length }} />
    </>
  );
}

function blockersNote(blockers: number): string {
  if (blockers === 0) {
    return "no blockers";
  }

  return blockers === 1 ? "1 blocker" : `${blockers} blockers`;
}

// The agents' latest estimate (record_estimate, any agent), split into human and agent time (user request 2026-10-18).
function estimateOf(detail: PbiDetail): { hours: number; agentHours: number | null } | null {
  if (!detail.estimate) {
    return null;
  }

  return { hours: Number(detail.estimate.humanHours), agentHours: detail.estimate.agentHours === null ? null : Number(detail.estimate.agentHours) };
}
