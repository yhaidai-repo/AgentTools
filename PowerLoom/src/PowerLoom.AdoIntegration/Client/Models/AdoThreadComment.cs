namespace PowerLoom.AdoIntegration.Client.Models;

// A person's comment on a pull request thread (no system comments such as votes and pushes): which thread, who wrote it
// (unique name), when, and what it says (Markdown as the author wrote it).
public sealed record AdoThreadComment(int ThreadId, int CommentId, string? Author, DateTime? PublishedAt, string Content = "")
{
    // How the review remembers it saw a comment (`code_review.seen_comments`).
    public string Key => $"{ThreadId}:{CommentId}";
}
