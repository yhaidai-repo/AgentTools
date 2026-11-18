import { isCancellableTask } from "@powerloom/core/src/cancelTask";
import { isDeletableItem } from "@powerloom/core/src/deleteItem";
import { isHumanTaskData } from "@powerloom/core/src/humanTasks";
import { isRerunnableTask } from "@powerloom/core/src/rerunTask";
import { taskBucket } from "@powerloom/core/src/tasks/taskLooks";
import Link from "next/link";
import { AutoRefresh } from "../components/AutoRefresh";
import { ExternalLink } from "../components/ExternalLink";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { Dropdown } from "../components/Dropdown";
import { HeroStat } from "../components/HeroStat";
import { PbiLinkedText } from "../components/PbiLinkedText";
import { RunningStrip } from "../components/RunningStrip";
import { FlowTag, TaskKindTag, TaskStatePill } from "../components/TaskTags";
import { TimeAgo } from "../components/TimeAgo";
import { formatAge } from "../lib/format";
import { GRID_REFRESH_MS } from "../lib/gridRefresh";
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

// A task's header, like the PBI page's (user request 2026-10-18): where it sits, what it is and its state, one primary
// action, its facts, a few numbers and its way from created to done. While a run works on the task, the same strip as
// the PBI page's says so (agent, timer, its live trace) and the page follows it, with the Live mark under the
// breadcrumbs; otherwise it holds still, so its forms aren't re-rendered.
export function ItemHeader({ page, hrefs, parts }: ItemHeaderProps) {
  const { detail } = page;
  const { item } = detail;
  const waitsForYou = taskBucket(item) === "you";
  const running = detail.runs.find((run) => run.outcome === "running") ?? null;
  const isRunning = running !== null;

  return (
    <>
      <Breadcrumbs crumbs={hrefs.crumbs(item)} />
      <AutoRefresh active={isRunning} intervalMs={GRID_REFRESH_MS} />
      {parts.watch}
      <section className="pbi-hero">
        <div className="hero-top">
          <div className="hero-title">
            <div className="hero-id"><span className="id">{item.id}</span><TaskKindTag kind={item.kind} /><FlowTag data={item.data} executionHref={hrefs.execution} /><TaskStatePill task={item} /></div>
            <h1 className="item-title-head"><PbiLinkedText text={item.title} hrefs={hrefs} /></h1>
          </div>
          <div className="hero-actions">
            {waitsForYou && <a className="button" href="#answer">{item.kind === "question" ? "Answer" : item.kind === "finding" ? "Review" : "Close the task"}</a>}
            {parts.continueAction}
            {(isRerunnableTask(item) || isCancellableTask(item) || isDeletableItem(item)) && (
              <Dropdown label="More actions" align="right" pill trigger={<span aria-hidden="true">⋯</span>}>
                {isRerunnableTask(item) && <parts.RerunButton adoId={item.pbiId} itemId={item.id} inMenu />}
                {isCancellableTask(item) && <parts.CancelButton adoId={item.pbiId} itemId={item.id} />}
                {isDeletableItem(item) && <parts.DeleteButton adoId={item.pbiId} itemId={item.id} />}
              </Dropdown>
            )}
          </div>
        </div>
        <Facts detail={detail} pbi={page.pbi} hrefs={hrefs} />
        <Stats detail={detail} />
        {running && <RunningStrip run={running} agentLabel={page.runningLabel ?? running.stage} itemHref={null} runHref={hrefs.run(running.id)} />}
        <ItemProgress item={item} running={isRunning} />
      </section>
    </>
  );
}

function Facts({ detail, pbi, hrefs }: { detail: Detail; pbi: ItemPageData["pbi"]; hrefs: TaskHrefs }) {
  const { item } = detail;
  const noteHref = item.vaultPath ? hrefs.note(item.vault, item.vaultPath) : null;

  return (
    <div className="hero-facts">
      {item.pbiId !== null && <PbiFact pbiId={item.pbiId} pbi={pbi} hrefs={hrefs} />}
      {item.parentId && <Fact label="From"><Link href={hrefs.task({ id: item.parentId, pbiId: item.pbiId })}>{item.parentId}</Link></Fact>}
      {item.createdByRun && <Fact label="Created by"><Link href={hrefs.run(item.createdByRun)}>RUN-{item.createdByRun}</Link></Fact>}
      <Fact label="Updated"><span className="mono"><TimeAgo date={item.updatedAt} /></span></Fact>
      {item.vaultPath && <span className="fact-link">{noteHref ? <a href={noteHref}>Vault note</a> : <span>Vault note ({item.vaultPath})</span>}</span>}
    </div>
  );
}

// The PBI the task belongs to: its number linked to its page, the ADO mark linking to Azure DevOps when it has a page there, and its title.
export function PbiFact({ pbiId, pbi, hrefs }: { pbiId: number; pbi: ItemPageData["pbi"]; hrefs: TaskHrefs }) {
  return (
    <Fact label="PBI">
      <HrefLink href={hrefs.pbi(pbiId)}>PBI-{pbiId}</HrefLink>
      {pbi?.adoUrl && <ExternalLink className="ado-tag" href={pbi.adoUrl} title="Open in Azure DevOps">ADO ↗</ExternalLink>}
      {pbi && <span className="fact-note" title={pbi.title}>{pbi.title}</span>}
    </Fact>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <span className="fact"><b>{label}</b>{children}</span>;
}

// Steps to report breathes amber while the task waits for you; held shows why the dispatcher hasn't started it, blocked
// why the agents stopped trying.
function Stats({ detail }: { detail: Detail }) {
  const { item } = detail;
  const steps = isHumanTaskData(item.data) ? item.data.steps.length : null;
  const bucket = taskBucket(item);

  return (
    <div className="hero-stats item-stats">
      {steps !== null && <HeroStat label="Steps to report" value={String(steps)} tone={bucket === "you" ? "warn" : undefined} />}
      <HeroStat label={isClosed(bucket) ? "Took" : "Open for"} value={formatAge(ageOf(item, isClosed(bucket)))} />
      <HeroStat label="Runs" value={String(detail.runs.length)} />
      <HeroStat label="Assigned" value={assigneeLabel(item.assignee)} />
      {bucket === "held" && <p className="held-note">Held by the dispatcher: {[...new Set(item.heldBy)].join("; ")}</p>}
      {item.status === "blocked" && <p className="held-note">Blocked: {blockReason(detail)}</p>}
    </div>
  );
}

// Older blocks (budget stops and repeated failures before 2026-10-21) kept no reason: the last run and how it ended say it.
function blockReason(detail: Detail): string {
  const { item } = detail;
  const last = detail.runs[0];

  if (item.heldBy.length > 0) {
    return [...new Set(item.heldBy)].join("; ");
  }

  return last ? `its last run, RUN-${last.id}, ended ${last.outcome.replaceAll("-", " ")}. Re-run when the cause is fixed.` : "no reason was kept. Re-run when the cause is fixed.";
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
