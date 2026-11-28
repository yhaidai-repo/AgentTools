namespace PowerLoom.Features.Agents.RunOutputs.Models;

// The review's record of a run: what it reviewed, the comments it saw (so the sync queues no follow-up for them), and its
// summary and details, which are this run's version of the review. The runner sends the summary as it stands (`Ready`) and,
// when it would approve, the one with the approval gate (`Gated`); PowerLoom counts the comments still unresolved after this
// step's writes and stores the gated one while any of them is a blocker or major. `{blocking}` in either becomes the number
// of those and `new:<n>` the id the step's n-th new comment got.
public sealed record ReviewSummaryOutput(int PrId, string ReviewedCommit, int? ReviewedIteration, ReviewSummaryVariant Ready, ReviewSummaryVariant? Gated, List<string>? SeenCommentKeys);
