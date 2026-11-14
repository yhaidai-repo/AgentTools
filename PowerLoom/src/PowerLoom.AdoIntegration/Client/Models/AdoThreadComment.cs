namespace PowerLoom.AdoIntegration.Client.Models;

// A person's comment on a pull request thread (no system comments such as votes and pushes): which thread, who wrote it
// (unique name), when, and what it says (Markdown as the author wrote it). `FilePath` and `Line` say where the thread is on the PR's
// files; both are null for a comment on the PR itself.
public sealed record AdoThreadComment(int ThreadId, int CommentId, string? Author, DateTime? PublishedAt, string Content = "", string? FilePath = null, int? Line = null)
{
    // How the review remembers it saw a comment (`code_review.seen_comments`).
    public string Key => $"{ThreadId}:{CommentId}";
}
