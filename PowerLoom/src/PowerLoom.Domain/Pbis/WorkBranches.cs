using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Domain.Pbis;

// The branch a PBI is planned and built on, stored on the work item. A child item (a bug or task under a PBI, at any depth) works on the
// branch of the top of its parents unless a person gave it a branch of its own. It is stored at first use, so a parent chain or title that
// changes later never moves the work, and changes only when someone sets it; existing worktrees are never renamed: the next run opens the new branch from the repo's base.
public static class WorkBranches
{
    private const int DepthLimit = 50;

    private static readonly string[] WorkTaskKinds = [ItemKinds.Implement, ItemKinds.Fix];

    private static readonly ItemStatus[] OpenStatuses = [ItemStatus.Open, ItemStatus.InProgress];

    // The top of the item's parents ({0} is the item, {1} the depth limit). A parent PowerLoom doesn't have ends the chain; a parent
    // cycle stops at the limit.
    private const string TopOfParents = """
        with recursive up as (
            select ado_id, parent_id, 0 as depth from work_item where ado_id = {0}
            union all
            select parent.ado_id, parent.parent_id, up.depth + 1 from work_item parent join up on parent.ado_id = up.parent_id where up.depth < {1}
        )
        select work_item.* from work_item where ado_id = (select ado_id from up order by depth desc limit 1)
        """;

    // The item's stored branch; at first use, the top parent's stored branch or a new name built from the top parent (with its branch
    // type when one is set), stored on both; the branch it starts from (WorkBases), and the PBI's active pull requests (WorkBranchPullRequests). A run reads its branch here after its run row is
    // stored, inside the run outputs commit's transaction and under the top PBI's lock: a save waits for it and then sees the run, or the
    // run waits and reads the saved branch.
    public static async Task<Outcome<WorkBranchPlace>> StoreFirstAsync(PowerLoomDbContext db, int adoId, MissingBranch missing, CancellationToken cancellation)
    {
        var owner = await OwnerAsync(db, adoId, cancellation);

        if (owner is null)
            return Outcome<WorkBranchPlace>.Failure(Problem.NotFound($"PBI-{adoId} isn't in PowerLoom."));

        await LockAsync(db, owner.AdoId, cancellation);

        var branch = await StoredAsync(db, owner.AdoId, cancellation) ?? WorkBranchNames.Build(owner.AdoId, owner.Type, owner.Title, owner.BranchType);

        await db.Database.ExecuteSqlAsync($"update work_item set work_branch = {branch} where ado_id in ({adoId}, {owner.AdoId}) and work_branch is null", cancellation);

        var stored = await StoredAsync(db, adoId, cancellation) ?? branch;
        var workBase = await WorkBases.ResolveAsync(db, adoId, owner, missing, cancellation);
        var pullRequests = await WorkBranchPullRequests.ActiveAsync(db, [adoId, owner.AdoId, .. await PbiChildren.DescendantIdsAsync(db, owner.AdoId, cancellation)], cancellation);

        return Outcome<WorkBranchPlace>.Success(new WorkBranchPlace(stored, workBase, pullRequests));
    }

    // Sets a PBI's branch by hand (pbi.saveBranch), and its base when one is given (empty clears it: WorkBases.SaveAsync). A child item may
    // get a branch of its own, named with its own id, or rejoin its top parent's by naming that id; its base stays on the top of the parents.
    // The name follows the policy, and the child items under it that worked on the earlier branch move with it. Refused while the work is under
    // way on the earlier branch: a run working on any of them, or an open implement or fix task (an approved plan's implement task stays
    // open until it builds, and the plan lives in the earlier branch's worktree).
    public static async Task<Outcome<SavedWorkBranch>> SaveAsync(PowerLoomDbContext db, int adoId, string branch, string? workBase, CancellationToken cancellation)
    {
        var owner = await OwnerAsync(db, adoId, cancellation);

        if (owner is null)
            return Outcome<SavedWorkBranch>.Failure(Problem.NotFound($"PBI-{adoId} isn't in PowerLoom."));

        var problem = WorkBranchNames.PolicyProblem(branch, adoId, owner.AdoId) ?? BaseProblem(adoId, owner, workBase);

        if (problem is not null)
            return Outcome<SavedWorkBranch>.Failure(Problem.Invalid(problem));

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        await LockAsync(db, owner.AdoId, cancellation);

        var previous = await StoredAsync(db, adoId, cancellation);
        var moved = await ChildrenOnBranchAsync(db, adoId, previous, cancellation);
        var ids = moved.Prepend(adoId).ToList();
        var busy = await BusyProblemAsync(db, ids, cancellation);

        if (busy is not null)
            return Outcome<SavedWorkBranch>.Failure(Problem.Conflict(busy));

        await db.Database.ExecuteSqlAsync($"update work_item set work_branch = {branch} where ado_id = any({ids.ToArray()})", cancellation);
        await SaveBaseAsync(db, adoId, workBase, cancellation);
        await transaction.CommitAsync(cancellation);

        return Outcome<SavedWorkBranch>.Success(new SavedWorkBranch(adoId, branch, previous, moved, await StoredBaseAsync(db, adoId, cancellation)));
    }

    // Why a field of the branch can't be set on this item: it is a child item, and its base and branch type stay on the top of its parents.
    public static string? ChildProblem(int adoId, BranchOwner owner, string field)
    {
        return owner.AdoId == adoId ? null : $"PBI-{adoId} works on the branch of PBI-{owner.AdoId}, the top of its parents: set the {field} there.";
    }

    // The work item the branch belongs to: the top of the item's parents, the item itself when it has none.
    public static Task<BranchOwner?> OwnerAsync(PowerLoomDbContext db, int adoId, CancellationToken cancellation)
    {
        return db.WorkItems.FromSqlRaw(TopOfParents, adoId, DepthLimit).AsNoTracking().Select(row => new BranchOwner(row.AdoId, row.Type, row.Title, row.WorkBranch, row.BranchType, row.Tags, row.WorkBaseBranch, row.WorkBaseAt)).SingleOrDefaultAsync(cancellation);
    }

    // One branch change or branch read at a time per top PBI, until the transaction ends.
    private static Task LockAsync(PowerLoomDbContext db, int ownerId, CancellationToken cancellation)
    {
        return db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({$"work-branch:{ownerId}"}, 0))", cancellation);
    }

    private static async Task<string?> BusyProblemAsync(PowerLoomDbContext db, List<int> ids, CancellationToken cancellation)
    {
        var running = await PbiChildren.RunningRunOnAnyAsync(db, ids, cancellation);

        if (running is not null)
            return $"Run {running.Id} is still working on PBI-{running.PbiId} on the current branch; set the branch after it ends.";

        var task = await db.LocalItems.AsNoTracking().Where(item => item.PbiId != null && ids.Contains(item.PbiId.Value) && WorkTaskKinds.Contains(item.Kind) && OpenStatuses.Contains(item.Status)).OrderBy(item => item.Id).Select(item => item.Id).FirstOrDefaultAsync(cancellation);

        return task is null ? null : $"{task} still has to work on the current branch (an implement or fix task, which builds an approved plan from the branch's worktree); set the branch once it is done or cancelled.";
    }

    private static async Task<List<int>> ChildrenOnBranchAsync(PowerLoomDbContext db, int adoId, string? branch, CancellationToken cancellation)
    {
        if (branch is null)
            return [];

        var descendants = await PbiChildren.DescendantIdsAsync(db, adoId, cancellation);

        return await db.WorkItems.AsNoTracking().Where(row => descendants.Contains(row.AdoId) && row.WorkBranch == branch).OrderBy(row => row.AdoId).Select(row => row.AdoId).ToListAsync(cancellation);
    }

    private static string? BaseProblem(int adoId, BranchOwner owner, string? workBase)
    {
        if (workBase is null)
            return null;

        return ChildProblem(adoId, owner, "base") ?? WorkBases.NameProblem(workBase);
    }

    private static async Task SaveBaseAsync(PowerLoomDbContext db, int adoId, string? workBase, CancellationToken cancellation)
    {
        if (workBase is not null)
        {
            await WorkBases.SaveAsync(db, adoId, workBase, cancellation);
        }
    }

    private static Task<string?> StoredBaseAsync(PowerLoomDbContext db, int adoId, CancellationToken cancellation)
    {
        return db.WorkItems.AsNoTracking().Where(row => row.AdoId == adoId).Select(row => row.WorkBaseBranch).SingleOrDefaultAsync(cancellation);
    }

    private static Task<string?> StoredAsync(PowerLoomDbContext db, int adoId, CancellationToken cancellation)
    {
        return db.WorkItems.AsNoTracking().Where(row => row.AdoId == adoId).Select(row => row.WorkBranch).SingleOrDefaultAsync(cancellation);
    }
}
