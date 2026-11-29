import { REQUEST_CHANGES_OPTION, confirmsFacts, decisionOf, reviewAnswers, statesNothingToChange, type HandoffView, type ReviewAnswers } from "@powerloom/core";
import type { ReviewFacts } from "./models/ReviewFacts";
import type { ReviewOutcome } from "./models/ReviewOutcome";

// The review outcome comes first (user decision 2026-10-29): approve builds the plan; changes or corrected facts go back
// to planning, and so does a PBI or task changed since its plan (TaskDependencies releases a task however its dependency
// closed, so this check is the agent's); a cancelled review, or one closed without a decision, stops for a person. A run
// with approval auto (its run config) needs no review: its latest plan is approved, unless the work changed since.
export function decideReviewOutcome(facts: ReviewFacts): ReviewOutcome {
  if (facts.approval === "auto") {
    return planOutcome(null, facts);
  }

  const review = facts.reviews.at(-1);

  if (!review) {
    return { kind: "blocked", reason: "The task waits for no plan review (a hand-off with gate approve): implement only a reviewed plan." };
  }

  if (review.targetStatus !== "done") {
    return { kind: "blocked", reason: `${review.toItemId} was ${review.targetStatus}: the review never approved the plan.` };
  }

  return answeredOutcome(review, facts);
}

function answeredOutcome(review: HandoffView, facts: ReviewFacts): ReviewOutcome {
  const answers = reviewAnswers(review.targetResolution);

  if (answers.decision === "") {
    return { kind: "blocked", reason: `${review.toItemId} closed without a review decision.` };
  }

  const changes = changesOf(answers);
  const corrections = correctionsOf(answers);

  if (decisionOf(answers.decision) === "changes") {
    return changesOutcome(review, changes, corrections);
  }

  if (corrections === null) {
    return contradiction(review, "asked to correct the facts but wrote no correction");
  }

  if (corrections) {
    return { kind: "replan", reviewId: review.toItemId, reason: `${review.toItemId} approved but corrected the facts the plan rests on`, corrections };
  }

  return planOutcome(review.toItemId, facts);
}

function changesOutcome(review: HandoffView, changes: string | null, corrections: string | null): ReviewOutcome {
  if (changes === null) {
    return contradiction(review, "asked for changes but wrote none");
  }

  return { kind: "replan", reviewId: review.toItemId, reason: `${review.toItemId} asked for changes`, corrections: [changes, corrections].filter(Boolean).join("\n\n") };
}

// The review contradicts itself (a decision for changes, "Changes: ok"): the person is asked what they meant instead of the
// plan going back to planning or being built.
function contradiction(review: HandoffView, what: string): ReviewOutcome {
  return { kind: "unclear", reviewId: review.toItemId, reason: `${review.toItemId} ${what}: its answers don't agree` };
}

// The changes a review asks for, in the words it was answered with: the decision's own text (`changes: …`), or the form's
// box (or its note) after Request changes. Null when it asks for changes and says none.
function changesOf(answers: ReviewAnswers): string | null {
  const text = [answers.decision, answers.changes, answers.note].find((candidate) => candidate !== "" && !isChoice(candidate) && !statesNothingToChange(candidate));

  return text ?? null;
}

function isChoice(text: string): boolean {
  return text.toLowerCase() === REQUEST_CHANGES_OPTION.toLowerCase();
}

// "" when the facts are confirmed; the corrections when they are given; null when the facts are marked Correct with none written.
function correctionsOf(answers: ReviewAnswers): string | "" | null {
  if (confirmsFacts(answers.facts)) {
    return "";
  }

  const text = [answers.corrections, answers.facts, answers.note].find((candidate) => candidate !== "" && !statesNothingToChange(candidate));

  return text === undefined ? null : `Corrected facts and assumptions: ${text}`;
}

function planOutcome(reviewId: string | null, facts: ReviewFacts): ReviewOutcome {
  if (!facts.plan) {
    return { kind: "blocked", reason: `${reviewId ? `${reviewId} approved, but the` : "No plan approval is required, but the"} ${facts.subject} has no stored plan to implement.` };
  }

  if (hasWorkChanged(facts)) {
    return { kind: "replan", reviewId, reason: `the ${facts.subject} changed after plan v${facts.plan.version} was made`, corrections: `The ${facts.subject}'s title, description or acceptance criteria changed after the plan was made and reviewed: plan again from the ${facts.subject} as it is now.` };
  }

  return { kind: "approved", reviewId, planVersion: facts.plan.version };
}

// A plan stored before the hash was kept can't tell; it counts as unchanged.
function hasWorkChanged(facts: ReviewFacts): boolean {
  const planned = facts.plan?.contentHash ?? null;

  return planned !== null && planned !== facts.contentHash;
}
