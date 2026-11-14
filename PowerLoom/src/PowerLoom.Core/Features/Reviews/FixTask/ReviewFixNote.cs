using System.Text.RegularExpressions;
using PowerLoom.Features.Reviews.FixTask.Models;

namespace PowerLoom.Features.Reviews.FixTask;

// The note of the one task that fixes a review's open comments: the PR and its branch and the ids of the comments it carries. The comments
// themselves (place, issue, answer) are listed once, in the run's <fix-task> block, which reads them from the review. The note's last line
// is for PowerLoom: which comments the task carries, so the next fix task of the review leaves them out while this one is open. A task takes
// what ReviewFixBudget lets in (at most 300 comments), so the note always fits.
public static partial class ReviewFixNote
{
    public static string MarkerLikeOf(int prId) => $"%<!-- review-fix pr={prId} %";

    public static string Build(ReviewFixPullRequest pr, IReadOnlyList<string> commentIds)
    {
        var ids = string.Join(", ", commentIds);

        return string.Join("\n",
            $"Fix the open review comments of PR {pr.Id} \"{pr.Title}\" (repo {pr.RepoName}).",
            $"Branch: {BranchName(pr.SourceRef)} (the PR's source branch; its target is {BranchName(pr.TargetRef)}).",
            "Change that branch so each comment is resolved. Where the person's answer says not to fix it, follow the answer and leave the code. Say in your result what you did for each comment id.",
            $"Each comment's place, issue and answer are in the run's fix-task block, and on the review page of PR {pr.Id}.",
            "",
            $"Comments ({commentIds.Count}): {ids}",
            "",
            $"<!-- review-fix pr={pr.Id} comments={string.Join(",", commentIds)} -->");
    }

    // The comment ids in the note's last marker: a comment whose own text looks like one changes nothing.
    public static IReadOnlyList<string> CommentIdsIn(string? note)
    {
        var last = MarkerPattern().Matches(note ?? "").LastOrDefault();

        return last is null ? [] : last.Groups[2].Value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
    }

    public static string BranchName(string reference) => reference.StartsWith("refs/heads/", StringComparison.Ordinal) ? reference["refs/heads/".Length..] : reference;

    [GeneratedRegex(@"<!-- review-fix pr=(\d+) comments=([^>]*?) -->")]
    private static partial Regex MarkerPattern();
}
