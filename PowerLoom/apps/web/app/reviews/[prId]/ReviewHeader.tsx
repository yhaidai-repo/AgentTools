import { sumWallMs } from "@powerloom/core";
import { StationLine, WorkEffortStats, WorkFact, WorkHeader, WorkStat, reviewWorkStatus, type StationState, type WorkTotals } from "@powerloom/ui";
import Link from "next/link";
import { ContinueChat } from "@/components/ContinueChat";
import { RunWatch } from "@/components/RunWatch";
import { RunningStrip } from "@/components/RunningStrip";
import { TimeAgo } from "@/components/TimeAgo";
import { personName } from "@/lib/personName";
import { branchName, isReviewClosed, reviewHeading } from "@/lib/reviewLooks";
import { reviewsUrl } from "@/lib/reviewsUrl";
import type { BetterReviewDetails } from "@/models/BetterReviewDetails";
import type { ReviewDetail } from "@/models/ReviewDetail";
import type { ReviewState } from "@/models/ReviewState";
import { PrSiteTag } from "../PrSiteTag";
import { QueueReviewButton } from "../QueueReviewButton";
import { NewPushesMark, newPushesLabel } from "../ReviewBadges";
import { betterReviewOf } from "./BetterReviewInfo";
import { ReviewMoreActions } from "./ReviewMoreActions";

const TRACK_NAMES = ["Queued", "Reviewing", "Reviewed"];

const TRACK_STATES: Record<ReviewState, StationState[]> = {
  "not reviewed": ["ahead", "ahead", "ahead"],
  queued: ["current", "ahead", "ahead"],
  reviewing: ["passed", "current", "ahead"],
  reviewed: ["passed", "passed", "current"],
  failed: ["passed", "failed", "ahead"],
};

// A review's header, on the shared work header (headers standard, user decision 2026-11-28).
export function ReviewHeader({ detail }: { detail: ReviewDetail }) {
  const { pr } = detail;
  const isClosed = isReviewClosed(detail);

  return (
    <WorkHeader
      crumbs={[{ label: "Reviews", href: reviewsUrl({ status: isClosed ? "closed" : "active", focus: pr.id }) }, { label: `PR ${pr.id}` }]}
      watch={<RunWatch />}
      id={reviewHeading(pr)}
      status={reviewWorkStatus(detail.state, isClosed)}
      marks={<><PrSiteTag url={pr.url} origin={pr.origin} /><NewPushesMark row={detail} /></>}
      title={pr.title}
      actions={<Actions detail={detail} />}
      facts={{ context: contextFacts(detail), own: <OwnFacts detail={detail} />, time: <ReviewedFact detail={detail} /> }}
      stats={<Stats detail={detail} />}
      notes={<Notes detail={detail} />}
      live={<Live detail={detail} />}
      track={<Track state={detail.state} />}
    />
  );
}

function Actions({ detail }: { detail: ReviewDetail }) {
  const { pr, review } = detail;
  const isClosed = isReviewClosed(detail);

  return (
    <>
      <QueueReviewButton prId={pr.id} state={detail.state} hasBeenReviewed={review.reviewedAt !== null} />
      {!isClosed && <ContinueChat target={{ kind: "review", prId: pr.id }} />}
      <ReviewMoreActions prId={pr.id} isClosed={isClosed} hasAdo={pr.origin === "ado"} />
    </>
  );
}

// A list, not a component: the header drops the group when it has no fact.
function contextFacts(detail: ReviewDetail) {
  const pbis = detail.pr.workItemIds.map((id) => <WorkFact key={id} label="PBI"><Link href={`/pbis/${id}`}>PBI-{id}</Link></WorkFact>);

  return [...pbis, isStartedByFlow(detail) && <WorkFact key="started-by" label="Started by">Flow</WorkFact>];
}

// Review tasks come newest first; a flow leaves its trigger on the task it creates.
function isStartedByFlow({ tasks }: ReviewDetail): boolean {
  const data = tasks[0]?.data as { trigger?: unknown } | null | undefined;

  return Boolean(data?.trigger);
}

function OwnFacts({ detail }: { detail: ReviewDetail }) {
  const { pr, review } = detail;
  const better = betterReviewOf(review.details ?? null);

  return (
    <>
      <WorkFact label="Repo">{pr.repoName}</WorkFact>
      <WorkFact label="Branch"><span className="mono">{branchName(pr.sourceRef)} → {branchName(pr.targetRef)}</span></WorkFact>
      {pr.author && <WorkFact label="Author">{personName(pr.author)}</WorkFact>}
      {better && <WorkFact label="Mode">{modeText(better)}</WorkFact>}
      {pr.isDraft && <span className="draft-tag">draft</span>}
    </>
  );
}

function modeText(details: BetterReviewDetails): string {
  return details.mode.kind === "follow-up" ? `follow-up since ${details.mode.baseCommit.slice(0, 8)}` : `full (${details.mode.reason})`;
}

function ReviewedFact({ detail: { review } }: { detail: ReviewDetail }) {
  return (
    <WorkFact label="Reviewed">
      <span className="mono">{review.reviewedCommit ? <>{review.reviewedCommit.slice(0, 8)} · <TimeAgo date={review.reviewedAt} /></> : "not yet"}</span>
    </WorkFact>
  );
}

// Open comments breathe amber while you have some to answer.
function Stats({ detail }: { detail: ReviewDetail }) {
  const fixed = detail.allComments.filter((comment) => comment.status === "fixed").length;

  return (
    <>
      <WorkStat label="Open comments" value={String(detail.comments.open)} tone={detail.comments.open > 0 ? "warn" : undefined} />
      <WorkStat label="Comments" value={String(detail.comments.total)} note={fixed > 0 ? `${fixed} fixed` : undefined} />
      <WorkEffortStats totals={reviewTotals(detail.runs)} />
    </>
  );
}

// Every run counts, also one still going, which has no usage record yet.
function reviewTotals(runs: ReviewDetail["runs"]): WorkTotals {
  const records = runs.flatMap((row) => (row.usage ? [row.usage] : []));

  return {
    runs: runs.length,
    tokens: records.reduce((sum, record) => sum + record.inputTokens + record.outputTokens + record.cacheReadTokens + record.cacheWriteTokens, 0),
    costUsd: records.reduce((sum, record) => sum + record.costUsd, 0),
    accountingComplete: records.every((record) => record.accountingComplete !== false),
    durationMs: sumWallMs(runs.map((row) => row.run), new Date()),
    workingMs: records.reduce((sum, record) => sum + record.durationMs, 0),
  };
}

function Notes({ detail }: { detail: ReviewDetail }) {
  const { review } = detail;

  return (
    <>
      {isReviewClosed(detail) && <p className="review-note">Closed{review.closedReason ? `: ${review.closedReason}` : ""}. Starting a review reopens it.</p>}
      {detail.hasNewCommits && <NewPushesBanner detail={detail} />}
    </>
  );
}

// The PR moved past the reviewed commit: nothing re-reviews it on its own (user decision 2026-10-02), so the rerun sits
// right in the note.
function NewPushesBanner({ detail }: { detail: ReviewDetail }) {
  const { pr, review } = detail;

  return (
    <div className="new-pushes-banner">
      <span className="dot warn" />
      <span className="banner-what"><b>{newPushesLabel(detail.newPushes)} since this review.</b> <span className="mono">latest {pr.sourceCommit.slice(0, 8)} · seen <TimeAgo date={pr.syncedAt} /></span></span>
      <QueueReviewButton prId={pr.id} state={detail.state} hasBeenReviewed={review.reviewedAt !== null} />
    </div>
  );
}

function Live({ detail }: { detail: ReviewDetail }) {
  const running = detail.runs.find(({ run }) => run.outcome === "running")?.run;

  if (!running) {
    return null;
  }

  return <RunningStrip run={running} itemHref={running.itemId ? `/tasks/${running.itemId}` : null} />;
}

function Track({ state }: { state: ReviewState }) {
  const stations = TRACK_NAMES.map((name, index) => ({ key: name, name, state: TRACK_STATES[state][index], detail: "", note: null }));

  return <StationLine stations={stations} running={state === "reviewing"} />;
}
