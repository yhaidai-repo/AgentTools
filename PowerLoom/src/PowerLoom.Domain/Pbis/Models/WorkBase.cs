namespace PowerLoom.Domain.Pbis.Models;

// The branch a work branch starts from (WorkBases): `Branch` when the item names one, `Question` when a person has to say it first (a
// hot-fix without a clear base), both null for the repo's base branch.
public sealed record WorkBase(string? Branch, string? Question)
{
    public static readonly WorkBase RepoBase = new(null, null);

    public static WorkBase Of(string branch) => new(branch, null);

    public static WorkBase Ask(string question) => new(null, question);
}
