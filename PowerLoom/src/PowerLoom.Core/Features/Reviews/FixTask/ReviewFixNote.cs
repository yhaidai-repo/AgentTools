using System.Text.RegularExpressions;
using PowerLoom.Features.Reviews.FixTask.Models;

namespace PowerLoom.Features.Reviews.FixTask;

// The note of the one task that fixes a review's open comments: the PR and its branch, then each comment with where it is, the issue and
// the person's answer. Its last line is for PowerLoom: which comments the task carries, so the next fix task of the review leaves them out
// while this one is open. The note always fits the description (Max): each issue and answer is cut, tighter as the review is longer, and
// when even that is too long the comments that don't fit are only named by id, the first few and "and N more" (their full text is on the
// review page); the marker carries them all, and a task takes at most MaxComments, so the marker fits too.
public static partial class ReviewFixNote
{
    public const int Max = 19_000;
    public const int MaxComments = 500;
    private const int NamedWhenTooLong = 20;

    private static readonly int[] TextCaps = [1_500, 600, 250, 100];

    public static string MarkerLikeOf(int prId) => $"%<!-- review-fix pr={prId} %";

    public static string Build(ReviewFixPullRequest pr, IReadOnlyList<ReviewFixComment> comments)
    {
        foreach (var cap in TextCaps)
        {
            var note = NoteOf(pr, comments, comments.Count, cap);

            if (note.Length <= Max)
                return note;
        }

        return WithIdsOnly(pr, comments);
    }

    // The comment ids in the note's last marker: a comment whose own text looks like one changes nothing.
    public static IReadOnlyList<string> CommentIdsIn(string? note)
    {
        var last = MarkerPattern().Matches(note ?? "").LastOrDefault();

        return last is null ? [] : last.Groups[2].Value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
    }

    public static string BranchName(string reference) => reference.StartsWith("refs/heads/", StringComparison.Ordinal) ? reference["refs/heads/".Length..] : reference;

    // As many comments in full (at the tightest cut) as fit, the rest by id.
    private static string WithIdsOnly(ReviewFixPullRequest pr, IReadOnlyList<ReviewFixComment> comments)
    {
        var listed = comments.Count;

        while (listed > 0 && NoteOf(pr, comments, listed, TextCaps[^1]).Length > Max)
            listed = (int)(listed * 0.8);

        return NoteOf(pr, comments, listed, TextCaps[^1]);
    }

    private static string NoteOf(ReviewFixPullRequest pr, IReadOnlyList<ReviewFixComment> comments, int listed, int cap)
    {
        var rest = comments.Skip(listed).ToList();
        var lines = new List<string>
        {
            $"Fix the open review comments of PR {pr.Id} \"{pr.Title}\" (repo {pr.RepoName}).",
            $"Branch: {BranchName(pr.SourceRef)} (the PR's source branch; its target is {BranchName(pr.TargetRef)}).",
            "Change that branch so each comment below is resolved. Where the person's answer says not to fix it, follow the answer and leave the code. Say in your result what you did for each comment id.",
            "",
            $"Comments ({comments.Count}):",
        };

        lines.AddRange(comments.Take(listed).SelectMany(comment => CommentLines(comment, cap)));

        if (rest.Count > 0)
            lines.AddRange(["", $"{rest.Count} more comment(s), too long to list here; read each on the review page of PR {pr.Id}: {NamedIds(rest)}."]);

        lines.AddRange(["", $"<!-- review-fix pr={pr.Id} comments={string.Join(",", comments.Select(comment => comment.Id))} -->"]);

        return string.Join("\n", lines);
    }

    private static string NamedIds(IReadOnlyList<ReviewFixComment> rest)
    {
        var named = string.Join(", ", rest.Take(NamedWhenTooLong).Select(comment => comment.Id));

        return rest.Count > NamedWhenTooLong ? $"{named} and {rest.Count - NamedWhenTooLong} more" : named;
    }

    private static IEnumerable<string> CommentLines(ReviewFixComment comment, int cap)
    {
        var place = comment.StartLine == comment.EndLine ? $"{comment.File}:{comment.StartLine}" : $"{comment.File}:{comment.StartLine}-{comment.EndLine}";

        return ["", $"{comment.Id} · {place} · {comment.Severity}", $"Issue: {Cut(comment.Issue, cap)}", $"Answer: {(string.IsNullOrWhiteSpace(comment.Answer) ? "(none yet)" : Cut(comment.Answer, cap))}"];
    }

    private static string Cut(string text, int cap)
    {
        var trimmed = text.Trim();

        return trimmed.Length > cap ? $"{trimmed[..cap]}…" : trimmed;
    }

    [GeneratedRegex(@"<!-- review-fix pr=(\d+) comments=([^>]*?) -->")]
    private static partial Regex MarkerPattern();
}
