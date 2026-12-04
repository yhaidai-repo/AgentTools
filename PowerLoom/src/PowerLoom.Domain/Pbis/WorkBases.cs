using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Reviews;

namespace PowerLoom.Domain.Pbis;

// The branch a PBI's work branch starts from, as the powerloom-create-branch skill's Base rule states it (KI-024, user decision 2026-11-26):
// the base decided last, by a person setting it (pbi.saveBranch) or by the newest answer to a base-branch question (the form field
// `baseBranch`) on the PBI or any item under the top of its parents (the base is always the top's: a child item with a branch of its own starts from it too); else, for a hot-fix (tagged on the item or a parent), a question for a
// person, also on Auto, since a hot-fix is built for a release branch and never on the repo's base; else the repo's base branch. The base
// is stored with when it was decided, so planning, implementation and review read the same one and a later answer or setting replaces it.
public static class WorkBases
{
    public const string BaseBranchField = "baseBranch";

    private const string RemotePrefix = "origin/";

    private const int DepthLimit = 50;

    // The spellings the skill lists, compared ignoring case.
    private static readonly string[] HotFixTags = ["hot-fix", "hotfix"];

    private static readonly char[] TagSeparators = [';', ','];

    // The tags of the item and of each of its parents ({0} is the item, {1} the depth limit).
    private const string TagsUpTheParents = """
        with recursive up as (
            select ado_id, parent_id, tags, 0 as depth from work_item where ado_id = {0}
            union all
            select parent.ado_id, parent.parent_id, parent.tags, up.depth + 1 from work_item parent join up on parent.ado_id = up.parent_id where up.depth < {1}
        )
        select tags as "Value" from up where tags is not null
        """;

    // Called under the top PBI's branch lock (WorkBranches.StoreFirstAsync). A new answer naming a branch the remote doesn't have (`missing`,
    // IRemoteBranches) isn't stored: a person is asked again.
    public static async Task<WorkBase> ResolveAsync(PowerLoomDbContext db, int adoId, BranchOwner owner, MissingBranch missing, CancellationToken cancellation)
    {
        var family = await FamilyAsync(db, owner.AdoId, cancellation);
        var answer = await NewestAnswerAsync(db, family, cancellation);

        if (answer is not null && IsNewer(answer.At, owner.WorkBaseAt))
        {
            return await TakeAnswerAsync(db, family, owner.AdoId, answer, missing, cancellation);
        }

        if (owner.WorkBaseBranch is { } stored)
        {
            return WorkBase.Of(stored);
        }

        return await IsHotFixAsync(db, adoId, cancellation) ? WorkBase.Ask(MissingQuestion(owner.AdoId)) : WorkBase.RepoBase;
    }

    // A person sets the base (a branch name) or clears it (empty: the repo's base, or a question again for a hot-fix); answers given before
    // this no longer count. Called by WorkBranches.SaveAsync for the top of the parents, in its transaction.
    public static async Task SaveAsync(PowerLoomDbContext db, int ownerId, string given, CancellationToken cancellation)
    {
        var name = given.Trim().Length == 0 ? null : NameOf(given);

        await StoreAsync(db, await FamilyAsync(db, ownerId, cancellation), name, DateTime.UtcNow, cancellation);
    }

    // Why a base a person sets (pbi.saveBranch, pbi.update) is refused because the remote doesn't have it; null when it isn't set, is cleared
    // or is there.
    public static async Task<Problem?> MissingProblemAsync(int adoId, string? given, MissingBranch missing, CancellationToken cancellation)
    {
        if (given is null || given.Trim().Length == 0)
        {
            return null;
        }

        var problem = await missing(adoId, NameOf(given), cancellation);

        return problem is null ? null : Problem.Invalid($"The base can't be set: {problem}");
    }

    // Why a base someone sets can't be a branch name; null when it can (empty clears it).
    public static string? NameProblem(string given)
    {
        var name = given.Trim().Length == 0 ? "" : NameOf(given);

        if (name.Any(char.IsWhiteSpace) || name.Contains("..", StringComparison.Ordinal) || name.StartsWith('-'))
        {
            return $"\"{given}\" isn't a branch name for the base.";
        }

        return null;
    }

    public static bool IsHotFix(IEnumerable<string> tagLists)
    {
        return tagLists.SelectMany(tags => tags.Split(TagSeparators, StringSplitOptions.TrimEntries)).Any(tag => HotFixTags.Contains(tag, StringComparer.OrdinalIgnoreCase));
    }

    // The branch name a person typed, without `refs/heads/` or `origin/`.
    public static string NameOf(string answer)
    {
        var name = BranchRefs.NameOf(answer);

        return name.StartsWith(RemotePrefix, StringComparison.Ordinal) ? name[RemotePrefix.Length..] : name;
    }

    private static bool IsNewer(DateTime answeredAt, DateTime? decidedAt) => decidedAt is null || answeredAt > decidedAt;

    private static async Task<WorkBase> TakeAnswerAsync(PowerLoomDbContext db, int[] family, int ownerId, AnsweredBase answer, MissingBranch missing, CancellationToken cancellation)
    {
        var problem = await missing(ownerId, answer.Branch, cancellation);

        if (problem is not null)
        {
            return WorkBase.Ask($"The answered base {problem} Ask a person again which release branch PBI-{ownerId} is built from and that release's DB script folder.");
        }

        await StoreAsync(db, family, answer.Branch, answer.At, cancellation);

        return WorkBase.Of(answer.Branch);
    }

    private static async Task<bool> IsHotFixAsync(PowerLoomDbContext db, int adoId, CancellationToken cancellation)
    {
        var tags = await db.Database.SqlQueryRaw<string>(TagsUpTheParents, adoId, DepthLimit).ToListAsync(cancellation);

        return IsHotFix(tags);
    }

    // The top of the parents and every item under it: they share one work branch, so one base.
    private static async Task<int[]> FamilyAsync(PowerLoomDbContext db, int ownerId, CancellationToken cancellation)
    {
        var descendants = await PbiChildren.DescendantIdsAsync(db, ownerId, cancellation);

        return [ownerId, .. descendants];
    }

    private static async Task StoreAsync(PowerLoomDbContext db, int[] adoIds, string? branch, DateTime decidedAt, CancellationToken cancellation)
    {
        await db.Database.ExecuteSqlAsync($"update work_item set work_base_branch = {branch}, work_base_at = {decidedAt} where ado_id = any({adoIds})", cancellation);
    }

    private static async Task<AnsweredBase?> NewestAnswerAsync(PowerLoomDbContext db, int[] adoIds, CancellationToken cancellation)
    {
        var newest = await db.Database.SqlQuery<AnsweredBase>($"""
            select btrim(data->'answer'->'values'->>{BaseBranchField}) as "Branch", coalesce(closed_at, updated_at) as "At"
            from local_item
            where pbi_id = any({adoIds}) and kind = 'question' and status::text in ('answered', 'done')
              and coalesce(btrim(data->'answer'->'values'->>{BaseBranchField}), '') <> ''
            order by coalesce(closed_at, updated_at) desc, id desc
            limit 1
            """).ToListAsync(cancellation);

        return newest.Select(answer => answer with { Branch = NameOf(answer.Branch) }).FirstOrDefault();
    }

    private static string MissingQuestion(int ownerId) =>
        $"PBI-{ownerId} is a hot-fix, and no answered question names the branch it is built from. Ask a person which release branch it targets and that release's DB script folder.";
}
