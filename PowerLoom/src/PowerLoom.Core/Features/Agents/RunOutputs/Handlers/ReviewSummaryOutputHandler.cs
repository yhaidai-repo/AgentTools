using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// The review's record of a run: the commit reviewed (the next follow-up's anchor), its summary and details, the comments it
// saw, and the run's version of the review (code_review keeps only the latest; a run records one version).
public sealed class ReviewSummaryOutputHandler : IRunOutputHandler
{
    public string Kind => "review-summary";

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<ReviewSummaryOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var summary = read.Value;
        var problem = await ReviewPublicationLock.AcquireAsync(context.Db, summary.PrId, cancellation);

        if (problem is not null)
            return Outcome<AppliedOutput>.Failure(problem);

        var counts = await ReviewUnresolved.CountAsync(context.Db, summary.PrId, cancellation);
        var added = context.Written.GetValueOrDefault(ReviewCommentsOutputHandler.WrittenKey(summary.PrId)) ?? [];
        var chosen = counts.Blocking > 0 && summary.Gated is not null ? summary.Gated : summary.Ready;
        var stored = new StoredReviewSummary(ReviewAliases.Resolve(chosen.SummaryMd, added, counts.Blocking), ReviewAliases.Resolve(OutputPayloads.Raw(chosen.Details), added, counts.Blocking));

        await UpdateReviewAsync(context, summary, stored, counts.Unresolved > 0, cancellation);
        await AddVersionAsync(context, summary, stored, cancellation);
        await context.Db.SaveChangesAsync(cancellation);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(new { unresolved = counts.Unresolved, gated = ReferenceEquals(chosen, summary.Gated) }));
    }

    private static async Task UpdateReviewAsync(OutputContext context, ReviewSummaryOutput summary, StoredReviewSummary stored, bool hasUnresolved, CancellationToken cancellation)
    {
        var review = await context.Db.CodeReviews.SingleAsync(row => row.PrId == summary.PrId, cancellation);

        (review.ReviewedCommit, review.ReviewedIteration, review.SummaryMd, review.Details) = (summary.ReviewedCommit, summary.ReviewedIteration, stored.SummaryMd, stored.Details);
        (review.ReviewedAt, review.UpdatedAt) = (DateTime.UtcNow, DateTime.UtcNow);

        if (hasUnresolved)
            (review.Status, review.ClosedReason) = (ReviewStatus.Active, null);

        if (summary.SeenCommentKeys is not null)
            review.SeenComments = MergedKeys(review.SeenComments, summary.SeenCommentKeys);
    }

    private static string MergedKeys(string? seen, List<string> keys)
    {
        var earlier = seen is null ? [] : JsonSerializer.Deserialize<List<string>>(seen)!;

        return JsonSerializer.Serialize(earlier.Concat(keys).Distinct());
    }

    private static async Task AddVersionAsync(OutputContext context, ReviewSummaryOutput summary, StoredReviewSummary stored, CancellationToken cancellation)
    {
        if (await context.Db.CodeReviewVersions.AnyAsync(row => row.RunId == context.RunId, cancellation))
            return;

        context.Db.CodeReviewVersions.Add(new CodeReviewVersion { PrId = summary.PrId, RunId = context.RunId, ReviewedCommit = summary.ReviewedCommit, ReviewedIteration = summary.ReviewedIteration, SummaryMd = stored.SummaryMd, Details = stored.Details });
    }
}
