import Link from "next/link";
import { SelectAll } from "@/components/SelectAll";
import { TimeAgo } from "@/components/TimeAgo";
import { personName } from "@/lib/personName";
import { branchName, isReviewClosed, reviewIdLabel, reviewNeedsYou } from "@/lib/reviewLooks";
import type { ReviewRow } from "@/models/ReviewRow";
import { PrSiteTag } from "./PrSiteTag";
import { NewPushesMark, ReviewStatePill } from "./ReviewBadges";

// Four columns that fit (user, 2026-10-18: no sideways scroll): the facts of a PR go on a quiet line under its title.
// A review that needs you has an amber edge; a closed one is dimmed.
export function ReviewTable({ rows }: { rows: ReviewRow[] }) {
  return (
    <div className="panel review-table">
      <table className="data-table">
        <thead>
          <tr>
            <th className="col-select"><SelectAll name="prId" /></th>
            <th className="col-id">PR</th>
            <th>Pull request</th>
            <th className="col-state">Review</th>
            <th className="col-comments num" title="Comments done (fixed, withdrawn or outdated) / all comments">Resolved</th>
            <th className="col-updated num">Reviewed</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => <ReviewRowView key={row.pr.id} row={row} />)}
        </tbody>
      </table>
    </div>
  );
}

function ReviewRowView({ row }: { row: ReviewRow }) {
  const { pr } = row;
  const classes = [reviewNeedsYou(row) ? "needs-you" : "", isReviewClosed(row) ? "settled" : ""].filter(Boolean).join(" ");

  return (
    <tr id={`pr-${pr.id}`} className={classes || undefined}>
      <td className="col-select"><input type="checkbox" name="prId" value={pr.id} aria-label={`Select ${pr.id}`} /></td>
      <td className="col-id"><Link href={`/reviews/${pr.id}`} className="id" title={reviewIdLabel(pr).title}>{reviewIdLabel(pr).text}</Link><PrSiteTag url={pr.url} origin={pr.origin} /></td>
      <td className="title">
        <Link href={`/reviews/${pr.id}`} className="row-title" title={pr.title}>{pr.title}</Link>
        <div className="row-facts">
          <span>{pr.repoName}</span>
          {pr.author && <span>{personName(pr.author)}</span>}
          <span className="branch">→ {branchName(pr.targetRef)}</span>
          {pr.workItemIds.map((id) => <Link key={id} href={`/pbis/${id}`}>PBI-{id}</Link>)}
          <span>opened <TimeAgo date={pr.adoCreatedAt} /></span>
          {pr.isDraft && <span className="draft-tag">draft</span>}
        </div>
      </td>
      <td className="col-state"><ReviewStatePill row={row} /><NewPushesMark row={row} /></td>
      <td className="col-comments num"><CommentCounts row={row} /></td>
      <td className="col-updated num"><TimeAgo date={row.review.reviewedAt} /></td>
    </tr>
  );
}

// How many of the PR's comments are done out of all of them: fixed, withdrawn or outdated. Only an open comment waits for the person, so only
// it makes the count amber. An answered one is not counted as done (the next review run reads the answer and accepts or reopens it), but it is
// said on its own line, in grey: the person has nothing left to do for it.
export function CommentCounts({ row }: { row: ReviewRow }) {
  const { open, answered, total } = row.comments;

  if (row.review.reviewedAt === null) {
    return <span className="muted">–</span>;
  }

  return (
    <span title={toDoText(open, answered)}>
      <span className={open > 0 ? "text-warn" : undefined}>{total - open - answered} / {total}</span>
      {answered > 0 && <small className="comments-answered">{answered} answered</small>}
    </span>
  );
}

function toDoText(open: number, answered: number): string {
  const parts = [open > 0 ? `${open} open: waiting for you` : "", answered > 0 ? `${answered} answered: the next review run reads the answer` : ""].filter(Boolean);

  return parts.length === 0 ? "All done" : parts.join(", ");
}
