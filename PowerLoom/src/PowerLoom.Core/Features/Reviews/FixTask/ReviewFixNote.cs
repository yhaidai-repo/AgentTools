using PowerLoom.Features.Reviews.FixTask.Models;
using System.Text.RegularExpressions;

namespace PowerLoom.Features.Reviews.FixTask;

// The note of the one task that fixes a review's open comments: the PR and its branch and the ids of the comments it carries. The comments
// themselves (place, issue, answer) are listed once, in the run's <fix-task> block, which reads them from the review. The note's last line
// is for PowerLoom: which comments the task carries, so the next fix task of the review leaves them out while this one is open. A task takes
// what ReviewFixBudget lets in (at most 300 comments), so the note always fits.
public static partial class ReviewFixNote
{
    public static string MarkerLikeOf(int prId) => $"%<!-- review-fix pr={prId} %";

    // `ids` are the task's review comment ids and linked work item ids (ReviewFixItemIds).
    public static string Build(ReviewFixPullRequest pr, IReadOnlyList<string> ids)
    {
        var comments = ids.Where(id => !ReviewFixItemIds.IsWorkItem(id)).ToList();
        var workItems = ids.Where(ReviewFixItemIds.IsWorkItem).ToList();

        return string.Join("\n",
            [
                $"Fix {SubjectOf(comments.Count, workItems.Count)} of PR {pr.Id} \"{pr.Title}\" (repo {pr.RepoName}).",
                $"Branch: {BranchName(pr.SourceRef)} (the PR's source branch; its target is {BranchName(pr.TargetRef)}).",
                "Change that branch so each id listed below is resolved. Where the person's answer says not to fix a comment, follow the answer and leave the code. Say in your result what you did for each id.",
                $"The run's fix-task block has each comment's place, issue and answer, and each work item's title and description; the review page of PR {pr.Id} shows them too.",
                "",
                .. Listed("Comments", comments),
                .. Listed("Linked work items", workItems),
                "",
                $"<!-- review-fix pr={pr.Id} comments={string.Join(",", ids)} -->",
            ]);
    }

    private static string SubjectOf(int comments, int workItems)
    {
        if (workItems == 0)
        {
            return "the open review comments";
        }

        return comments == 0 ? "the work items linked in the comments" : "the open review comments and the work items linked in the comments";
    }

    private static string[] Listed(string name, List<string> ids)
    {
        return ids.Count == 0 ? [] : [$"{name} ({ids.Count}): {string.Join(", ", ids)}"];
    }

    // The ids in the note's last marker: a comment whose own text looks like one changes nothing.
    public static IReadOnlyList<string> IdsIn(string? note)
    {
        var last = MarkerPattern().Matches(note ?? "").LastOrDefault();

        return last is null ? [] : last.Groups[2].Value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
    }

    public static string BranchName(string reference) => reference.StartsWith("refs/heads/", StringComparison.Ordinal) ? reference["refs/heads/".Length..] : reference;

    [GeneratedRegex(@"<!-- review-fix pr=(\d+) comments=([^>]*?) -->")]
    private static partial Regex MarkerPattern();
}
