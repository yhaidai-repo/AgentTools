namespace PowerLoom.Features.Docs.CodeRules.Models;

// What moving a vault's review rules notes did, by file name: the ones moved and the ones left because a code rules note of that name exists.
public sealed record MigratedReviewRules(IReadOnlyList<string> Moved, IReadOnlyList<string> Left);
