import { workItemUrl, type AdoSettings } from "@powerloom/core";
import { InFlowTags, PlannedDates, WorkEffortStats, WorkFact, WorkHeader, WorkStat, pbiWorkStatus } from "@powerloom/ui";
import Link from "next/link";
import { Suspense } from "react";
import { AdoTag } from "@/components/AdoTag";
import { ContinueChat } from "@/components/ContinueChat";
import { NoteLink } from "@/components/NoteLink";
import { RunWatch } from "@/components/RunWatch";
import { RunningStrip } from "@/components/RunningStrip";
import { TimeAgo } from "@/components/TimeAgo";
import { TypeTag } from "@/components/TypeTag";
import { flowExecutionUrl } from "@/lib/flowUrl";
import { isOpen } from "@/lib/items";
import type { PbiDetail } from "@/lib/pbiDetail";
import { personName } from "@/lib/personName";
import { runHrefs } from "@/lib/runHrefs";
import { sprintName } from "@/lib/sprintProgress";
import type { MetroStation } from "@/models/MetroStation";
import type { PbiStarter } from "@/models/PbiStarter";
import { ContextSize } from "./ContextSize";
import { MoreActions } from "./MoreActions";
import { PipelineMetro } from "./PipelineMetro";
import { PreparePbiButton } from "./PreparePbiButton";

// Everything about the PBI at hand (user request 2026-10-18): what it is, one primary action, its facts, five numbers,
// the agent running now, and its way through the pipeline.
export function PbiHeader({ detail, stations, changedAt, ado }: { detail: PbiDetail; stations: MetroStation[]; changedAt: Date; ado: AdoSettings | null }) {
  const { pbi } = detail;
  const running = detail.runs.find((run) => run.outcome === "running") ?? null;
  const adoUrl = workItemUrl(ado, pbi);

  return (
    <WorkHeader
      watch={<RunWatch />}
      id={pbi.adoId}
      kind={<TypeTag type={pbi.type} bugSource={detail.bug?.source ?? null} />}
      status={pbiWorkStatus(pbi.pipelineStatus)}
      marks={<><AdoTag url={adoUrl} /><InFlowTags executionIds={pbi.flowExecutions} executionHref={flowExecutionUrl} /></>}
      title={pbi.title}
      actions={<Actions detail={detail} hasAdo={ado !== null} />}
      facts={{
        context: detail.createdBy && <StartedBy starter={detail.createdBy} />,
        own: <OwnFacts detail={detail} hasAdo={ado !== null} />,
        time: <TimeFacts pbi={pbi} changedAt={changedAt} />,
      }}
      stats={<Stats detail={detail} />}
      notes={<PlannedDates plan={detail.planned} />}
      live={running && <RunningStrip run={running} itemHref={`/pbis/${pbi.adoId}/items/${running.itemId}`} />}
      track={<PipelineMetro stations={stations} status={pbi.pipelineStatus} running={running !== null} />}
    />
  );
}

function Actions({ detail, hasAdo }: { detail: PbiDetail; hasAdo: boolean }) {
  const { pbi } = detail;

  return (
    <>
      <Continue detail={detail} />
      <PreparePbiButton adoId={pbi.adoId} />
      <MoreActions adoId={pbi.adoId} closedByUser={pbi.closedByUser} isClosed={pbi.pipelineStatus === "closed"} hasAdo={hasAdo} />
    </>
  );
}

// Shown once there is a plan (or a design from before planning), or once refinement alone made the PBI ready for dev (the chat then plans from the
// refinement); the reason it's disabled comes from the same check the click runs.
function Continue({ detail }: { detail: PbiDetail }) {
  const isReadyForDev = detail.pbi.pipelineStatus === "ready-for-dev";

  return detail.plan || detail.design || isReadyForDev ? <ContinueChat target={{ kind: "pbi", adoId: detail.pbi.adoId }} /> : null;
}

function StartedBy({ starter }: { starter: PbiStarter }) {
  return (
    <WorkFact label="Started by">
      {starter.runId === null ? starter.label : <Link href={runHrefs.run(starter.runId)}>{starter.label}</Link>}
    </WorkFact>
  );
}

// The PBI's facts on one line: links are the dotted ones.
function OwnFacts({ detail, hasAdo }: { detail: PbiDetail; hasAdo: boolean }) {
  const { pbi } = detail;

  return (
    <>
      {hasAdo && pbi.source === "ado" && <WorkFact label="ADO">{pbi.adoState}</WorkFact>}
      {pbi.iterationPath && <WorkFact label="Sprint"><span className="mono">{sprintName(pbi.iterationPath)}</span></WorkFact>}
      {pbi.priority !== null && <WorkFact label="Priority"><span className="mono">P{pbi.priority}</span></WorkFact>}
      {pbi.assignedTo && <WorkFact label="Assigned"><span title={pbi.assignedTo}>{personName(pbi.assignedTo)}</span></WorkFact>}
      {detail.repos.length > 0 && <WorkFact label="Repo">{detail.repos.map((repo) => repo.name).join(", ")}</WorkFact>}
      {detail.parent && <WorkFact label="Child of"><Link href={`/pbis/${detail.parent.adoId}`}>PBI-{detail.parent.adoId}</Link></WorkFact>}
      <Suspense fallback={<span className="chip">agent context ≈ …</span>}>
        <ContextSize pbi={pbi} />
      </Suspense>
    </>
  );
}

function TimeFacts({ pbi, changedAt }: { pbi: PbiDetail["pbi"]; changedAt: Date }) {
  return (
    <>
      <WorkFact label="Updated"><span className="mono"><TimeAgo date={changedAt} /></span></WorkFact>
      {pbi.vaultPath ? <span className="fact-link"><NoteLink vault={pbi.vault} path={pbi.vaultPath} label="Vault note" /></span> : <span className="text-faint">no note yet: Start writes it</span>}
    </>
  );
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
