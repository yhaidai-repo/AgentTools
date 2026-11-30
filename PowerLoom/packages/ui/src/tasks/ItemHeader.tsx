import { isCancellableTask } from "@powerloom/core/src/cancelTask";
import { isDeletableItem } from "@powerloom/core/src/deleteItem";
import { isHumanTaskData } from "@powerloom/core/src/humanTasks";
import { isReopenedByExecution, isRerunnableTask, isStoppableTask } from "@powerloom/core/src/rerunTask";
import { taskBucket } from "@powerloom/core/src/tasks/taskLooks";
import Link from "next/link";
import type { ReactNode } from "react";
import { AutoRefresh } from "../components/AutoRefresh";
import { ExternalLink } from "../components/ExternalLink";
import { LocalText } from "../components/LocalText";
import { Dropdown } from "../components/Dropdown";
import { RunningStrip } from "../components/RunningStrip";
import { FlowTag, TaskKindTag } from "../components/TaskTags";
import { TimeAgo } from "../components/TimeAgo";
import { WorkEffortStats } from "../components/work/WorkEffortStats";
import { WorkFact } from "../components/work/WorkFact";
import { WorkHeader } from "../components/work/WorkHeader";
import { WorkStat } from "../components/work/WorkStat";
import { formatAge } from "../lib/format";
import { GRID_REFRESH_MS } from "../lib/gridRefresh";
import { outcomeDot } from "../lib/runOutcomes";
import { taskWorkStatus } from "../lib/workStatus";
import type { ItemPageData } from "../models/ItemPageData";
import type { ItemParts } from "../models/ItemParts";
import type { TaskHrefs } from "../models/TaskHrefs";
import { ItemProgress } from "./ItemProgress";
import { HrefLink } from "../components/HrefLink";

interface ItemHeaderProps {
  page: ItemPageData;
  hrefs: TaskHrefs;
  parts: ItemParts;
}

type Detail = ItemPageData["detail"];
type Item = Detail["item"];

const STARTER_LABELS: Record<string, string> = {
  user: "You",
  schedule: "Schedule",
  agent: "Agent",
  "audio-capture": "Meeting capture",
};

// A task's header, like the PBI page's (user request 2026-10-18): where it sits, what it is and its state, one primary
// action, its facts, a few numbers and its way from created to done. While a run works on the task, the same strip as
// the PBI page's says so (agent, timer, its live trace) and the page follows it, with the Live mark under the
// breadcrumbs; otherwise it holds still, so its forms aren't re-rendered.
export function ItemHeader({ page, hrefs, parts }: ItemHeaderProps) {
  const { detail } = page;
  const { item } = detail;
  const running = detail.runs.find((run) => run.outcome === "running") ?? null;
  const isRunning = running !== null;

  return (
    <WorkHeader
      crumbs={hrefs.crumbs(item)}
      watch={<><AutoRefresh active={isRunning} intervalMs={GRID_REFRESH_MS} />{parts.watch}</>}
      id={item.id}
      kind={<TaskKindTag kind={item.kind} />}
      status={taskWorkStatus(item)}
      marks={<FlowTag item={item} executionHref={hrefs.execution} />}
      title={item.title}
      actions={<TaskActions item={item} hrefs={hrefs} parts={parts} />}
      facts={{
        context: <ContextFacts item={item} pbi={page.pbi} hrefs={hrefs} />,
        own: <WorkFact label="Assigned">{assigneeLabel(item.assignee)}</WorkFact>,
        time: <TimeFacts item={item} hrefs={hrefs} />,
      }}
      stats={<Stats detail={detail} usage={page.usage} />}
      notes={<Notes detail={detail} />}
      live={running && <RunningStrip run={running} agentLabel={page.runningLabel ?? running.stage} itemHref={null} runHref={hrefs.run(running.id)} />}
      track={<ItemProgress item={item} running={isRunning} />}
    />
  );
}

// A question and a finding that wait for you link to their section below. A human task has no link: its own "Close the task" section, with Done and
// Cancel task, is the one place to close it (a second control with the same name in the header was a duplicate).
function answerLinkLabel(item: Item): string | null {
  if (taskBucket(item) !== "you") {
    return null;
  }

  return item.kind === "question" ? "Answer" : item.kind === "finding" ? "Review" : null;
}

// Continue and Re-run are buttons of their own beside "Chat with <agent>", not entries of the ⋯ menu (user request 2026-11-30: a task that
// can continue shows Continue); the menu holds what is rarer and destructive.
export function TaskActions({ item, hrefs, parts }: { item: Item; hrefs: TaskHrefs; parts: ItemParts }) {
  const answerLabel = answerLinkLabel(item);

  return (
    <>
      {answerLabel && <a className="button" href="#answer">{answerLabel}</a>}
      <ContinueActions item={item} hrefs={hrefs} parts={parts} />
      {parts.continueAction}
      {isStoppableTask(item) && <parts.StopButton adoId={item.pbiId} itemId={item.id} />}
      {(isCancellableTask(item) || isDeletableItem(item)) && (
        <Dropdown label="More actions" align="right" pill trigger={<span aria-hidden="true">⋯</span>}>
          {isCancellableTask(item) && <parts.CancelButton adoId={item.pbiId} itemId={item.id} />}
          {isDeletableItem(item) && <parts.DeleteButton adoId={item.pbiId} itemId={item.id} />}
        </Dropdown>
      )}
    </>
  );
}

// Continue (keeps what is done) and Re-run (starts fresh) where the task can be reopened; Continue is the filled button on a blocked or stopped
// task. A step of a finished execution is reopened by its execution, so there the button leads to it.
function ContinueActions({ item, hrefs, parts }: { item: Item; hrefs: TaskHrefs; parts: ItemParts }) {
  if (isRerunnableTask(item)) {
    return <parts.RerunButton adoId={item.pbiId} itemId={item.id} inHeader isPrimary={item.status === "blocked"} />;
  }

  const executionHref = isReopenedByExecution(item) && item.flowExecutionId ? hrefs.execution(item.flowExecutionId) : "";

  return executionHref ? <HrefLink className="button secondary" href={executionHref} title="This step belongs to a finished flow run: Continue and Re-run are on that run's page">Continue in the flow</HrefLink> : null;
}

function ContextFacts({ item, pbi, hrefs }: { item: Item; pbi: ItemPageData["pbi"]; hrefs: TaskHrefs }) {
  return (
    <>
      {item.pbiId !== null && <PbiFact pbiId={item.pbiId} pbi={pbi} hrefs={hrefs} />}
      {item.parentId && <WorkFact label="From"><Link href={hrefs.task({ id: item.parentId, pbiId: item.pbiId })}>{item.parentId}</Link></WorkFact>}
      <StartedByFact item={item} hrefs={hrefs} />
    </>
  );
}

function StartedByFact({ item, hrefs }: { item: Item; hrefs: TaskHrefs }) {
  const starter = starterOf(item, hrefs);

  return starter ? <WorkFact label="Started by">{starter}</WorkFact> : null;
}

// The run that made a task says more than the stored kind of starter; a task with neither stored shows nothing.
function starterOf(item: Item, hrefs: TaskHrefs): ReactNode {
  if (item.createdByRun) {
    return <Link href={hrefs.run(item.createdByRun)}>RUN-{item.createdByRun}</Link>;
  }

  const createdBy = createdByOf(item.data);

  if (createdBy === "flow") {
    return executionLinkOf(item.flowExecutionId, hrefs);
  }

  return STARTER_LABELS[createdBy] ?? null;
}

function createdByOf(data: unknown): string {
  return (data as { createdBy?: string } | null)?.createdBy ?? "";
}

// Nothing when there is no Flow app to link to.
function executionLinkOf(executionId: string | null, hrefs: TaskHrefs): ReactNode {
  const href = executionId ? hrefs.execution(executionId) : "";

  return href ? <HrefLink plain href={href}>{executionId}</HrefLink> : null;
}

function TimeFacts({ item, hrefs }: { item: Item; hrefs: TaskHrefs }) {
  const noteHref = item.vaultPath ? hrefs.note(item.vault, item.vaultPath) : null;

  return (
    <>
      <WorkFact label="Updated"><span className="mono"><TimeAgo date={item.updatedAt} /></span></WorkFact>
      {item.vaultPath && <span className="fact-link">{noteHref ? <a href={noteHref}>Vault note</a> : <span>Vault note ({item.vaultPath})</span>}</span>}
    </>
  );
}

// The PBI the task belongs to: its number linked to its page, the ADO mark linking to Azure DevOps when it has a page there, and its title.
export function PbiFact({ pbiId, pbi, hrefs }: { pbiId: number; pbi: ItemPageData["pbi"]; hrefs: TaskHrefs }) {
  return (
    <WorkFact label="PBI">
      <HrefLink href={hrefs.pbi(pbiId)}>PBI-{pbiId}</HrefLink>
      {pbi?.adoUrl && <ExternalLink className="ado-tag" href={pbi.adoUrl} title="Open in Azure DevOps">ADO ↗</ExternalLink>}
      {pbi && <span className="fact-note" title={pbi.title}>{pbi.title}</span>}
    </WorkFact>
  );
}

// Steps to report breathes amber while the task waits for you.
function Stats({ detail, usage }: { detail: Detail; usage: ItemPageData["usage"] }) {
  const { item } = detail;
  const steps = isHumanTaskData(item.data) ? item.data.steps.length : null;
  const bucket = taskBucket(item);
  const failedRuns = detail.runs.filter((run) => outcomeDot(run.outcome) === "error").length;

  return (
    <>
      {steps !== null && <WorkStat label="Steps to report" value={String(steps)} tone={bucket === "you" ? "warn" : undefined} />}
      <WorkStat label={isClosed(bucket) ? "Took" : "Open for"} value={formatAge(ageOf(item, isClosed(bucket)))} />
      {/* The totals count only runs with a usage record, which a run in progress has not got yet. */}
      {hasAgentWork(item.kind) && <WorkEffortStats totals={{ ...usage, runs: detail.runs.length }} failed={failedRuns} />}
    </>
  );
}

// A finding is a person's review of the tech-writer's draft: no agent runs on it, so its header shows no Runs, Agent time
// or Cost, which would always be 0 (user, 2026-11-29).
function hasAgentWork(kind: string): boolean {
  return kind !== "finding";
}

// Held shows why the dispatcher hasn't started the task, blocked why the agents stopped trying.
function Notes({ detail }: { detail: Detail }) {
  const { item } = detail;

  return (
    <>
      {taskBucket(item) === "held" && <p className="held-note">Held by the dispatcher: <LocalText text={[...new Set(item.heldBy)].join("; ")} /></p>}
      {item.status === "blocked" && <p className="held-note">Blocked: <LocalText text={blockReason(detail)} /></p>}
    </>
  );
}

// Older blocks (budget stops and repeated failures before 2026-10-21) kept no reason: the last run and how it ended say it.
function blockReason(detail: Detail): string {
  const { item } = detail;
  const last = detail.runs[0];

  if (item.heldBy.length > 0) {
    return [...new Set(item.heldBy)].join("; ");
  }

  return last ? `its last run, RUN-${last.id}, ended ${last.outcome.replaceAll("-", " ")}. Continue when the cause is fixed.` : "no reason was kept. Continue when the cause is fixed.";
}

// "agent:*" is any agent that takes the task's kind.
function assigneeLabel(assignee: string): string {
  if (assignee === "human") {
    return "You";
  }

  const agent = assignee.replace("agent:", "");

  return agent === "*" ? "Any agent" : agent;
}

function isClosed(bucket: string): boolean {
  return bucket === "done" || bucket === "cancelled";
}

// A closed task: from created to its last change; an open one: from created to now.
function ageOf(item: Detail["item"], closed: boolean): number {
  const end = closed ? new Date(item.updatedAt).getTime() : Date.now();

  return end - new Date(item.createdAt).getTime();
}
