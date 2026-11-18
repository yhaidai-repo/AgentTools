namespace PowerLoom.Features.Agents.RunOutputs.Models;

// `Action` is withdraw, keep, refine or fixed; `Body` rewords the comment on refine; `Anchor` moves a kept comment.
public sealed record ReviewCommentUpdate(string Id, string Action, string Reply, string? Body, ReviewCommentAnchor? Anchor);
