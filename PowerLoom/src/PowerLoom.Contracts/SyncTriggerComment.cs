namespace PowerLoom.Contracts;

// One of the reviewers' new comments a `pr.newComment` event carries: its thread and its id in the thread (ADO's comment id, which with the
// pull request names the comment there), who wrote it, where on the PR's files (both null for a
// comment on the PR itself) and what it says (Markdown as the author wrote it).
public sealed record SyncTriggerComment(int ThreadId, int CommentId, string? Author, string? File, int? Line, string Text);
