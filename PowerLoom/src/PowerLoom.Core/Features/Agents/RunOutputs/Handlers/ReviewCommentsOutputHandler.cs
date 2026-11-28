using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Reviews;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// A review run's decisions on earlier comments (fixed, kept and moved, refined, withdrawn), the earlier comments whose code
// changed and that it didn't decide on (outdated), and its new comments, numbered `RC-<pr>-<nnn>` per pull request.
public sealed class ReviewCommentsOutputHandler : IRunOutputHandler
{
    private static readonly Dictionary<string, ReviewCommentStatus> UpdatedStatus = new() { ["withdraw"] = ReviewCommentStatus.Withdrawn, ["keep"] = ReviewCommentStatus.Open, ["refine"] = ReviewCommentStatus.Open, ["fixed"] = ReviewCommentStatus.Fixed };

    public string Kind => "review-comments";

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<ReviewCommentsOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var review = read.Value;
        var problem = await ReviewPublicationLock.AcquireAsync(context.Db, review.PrId, cancellation) ?? ChangeProblem(review);

        if (problem is not null)
            return Outcome<AppliedOutput>.Failure(problem);

        await MoveBranchHeadAsync(context.Db, review, cancellation);
        await MarkOutdatedAsync(context.Db, review.OutdatedIds, cancellation);
        await ApplyUpdatesAsync(context.Db, review.Updates, cancellation);

        var added = await InsertCommentsAsync(context, review, cancellation);

        await context.Db.SaveChangesAsync(cancellation);

        var counts = await ReviewUnresolved.CountAsync(context.Db, review.PrId, cancellation);

        context.Written[WrittenKey(review.PrId)] = added;

        return Outcome<AppliedOutput>.Success(new AppliedOutput(new ReviewCommentsResult(added, counts.Unresolved), LinesOf(review, added)));
    }

    public static string WrittenKey(int prId) => $"review-comments:{prId}";

    private static Problem? ChangeProblem(ReviewCommentsOutput review)
    {
        var action = review.Updates.Select(update => update.Action).FirstOrDefault(name => !UpdatedStatus.ContainsKey(name));
        var severity = review.Comments.Select(comment => comment.Severity).FirstOrDefault(name => !Enum.TryParse<ReviewSeverity>(name, true, out _));

        if (action is not null)
            return Problem.Invalid($"Unknown comment action {action}; one of: {string.Join(", ", UpdatedStatus.Keys)}.");

        return severity is null ? null : Problem.Invalid($"Unknown comment severity {severity}.");
    }

    private static async Task MoveBranchHeadAsync(PowerLoomDbContext db, ReviewCommentsOutput review, CancellationToken cancellation)
    {
        if (review.LocalRepoCommit is null)
            return;

        await db.Database.ExecuteSqlAsync($"update pull_request set source_commit = {review.LocalRepoCommit}, synced_at = now() where id = {review.PrId} and origin in ({PullRequestOrigin.LocalRepo}, {PullRequestOrigin.Runner})", cancellation);
    }

    private static async Task MarkOutdatedAsync(PowerLoomDbContext db, List<string> ids, CancellationToken cancellation)
    {
        var comments = await db.ReviewComments.Where(row => ids.Contains(row.Id)).ToListAsync(cancellation);

        foreach (var comment in comments)
            (comment.Status, comment.UpdatedAt) = (ReviewCommentStatus.Outdated, DateTime.UtcNow);
    }

    private static async Task ApplyUpdatesAsync(PowerLoomDbContext db, List<ReviewCommentUpdate> updates, CancellationToken cancellation)
    {
        var ids = updates.Select(update => update.Id).ToList();
        var comments = await db.ReviewComments.Where(row => ids.Contains(row.Id)).ToDictionaryAsync(row => row.Id, cancellation);

        foreach (var update in updates.Where(update => comments.ContainsKey(update.Id)))
            Apply(comments[update.Id], update);
    }

    private static void Apply(ReviewComment comment, ReviewCommentUpdate update)
    {
        if (update.Action == "refine" && !string.IsNullOrEmpty(update.Body))
            comment.BodyMd = update.Body;

        if (update.Anchor is { } anchor)
            (comment.Commit, comment.StartLine, comment.EndLine, comment.CodeSnippet, comment.SnippetStartLine) = (anchor.Commit, anchor.StartLine, anchor.EndLine, anchor.Snippet, anchor.SnippetStartLine);

        (comment.Status, comment.AgentReplyMd, comment.UpdatedAt) = (UpdatedStatus[update.Action], update.Reply, DateTime.UtcNow);
    }

    private static async Task<List<string>> InsertCommentsAsync(OutputContext context, ReviewCommentsOutput review, CancellationToken cancellation)
    {
        var stem = $"RC-{review.PrId}-";
        var existing = await context.Db.ReviewComments.Where(row => row.PrId == review.PrId && row.Id.StartsWith(stem)).Select(row => row.Id).ToListAsync(cancellation);
        var first = existing.Select(id => int.TryParse(id.AsSpan(stem.Length), out var number) ? number : 0).DefaultIfEmpty(0).Max() + 1;
        var rows = review.Comments.Select((comment, index) => NewRow(context, review, comment, $"{stem}{first + index:D3}")).ToList();

        context.Db.ReviewComments.AddRange(rows);

        return rows.Select(row => row.Id).ToList();
    }

    private static ReviewComment NewRow(OutputContext context, ReviewCommentsOutput review, NewReviewComment comment, string id)
    {
        return new ReviewComment
        {
            Id = id, PrId = review.PrId, RunId = context.RunId, Commit = review.Commit, FilePath = comment.Path, StartLine = comment.StartLine, EndLine = comment.EndLine,
            Severity = Enum.Parse<ReviewSeverity>(comment.Severity, true), Category = comment.Category, BodyMd = comment.Body, CodeSnippet = comment.Snippet, SnippetStartLine = comment.SnippetStartLine,
        };
    }

    private static List<string> LinesOf(ReviewCommentsOutput review, List<string> added)
    {
        return [.. added, .. review.Updates.Select(update => $"{update.Id} {update.Action}"), .. review.OutdatedIds.Select(id => $"{id} outdated")];
    }
}
