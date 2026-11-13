using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Domain.Pbis;

// A PBI's child work items (bugs, tasks under it), nested to any depth (user decision 2026-11-11, replacing the one-level rule
// of 2026-10-09).
public static class PbiChildren
{
    private const int DepthLimit = 50;

    // The tree under a PBI at any depth ({0} is the PBI, {1} the depth limit): the one text both reads below are made from. A parent
    // cycle repeats rows until the limit, so the reads group them, and leave the PBI itself out: it is never its own descendant.
    private const string Tree = """
        with recursive tree as (
            select ado_id, 1 as depth from work_item where parent_id = {0}
            union all
            select child.ado_id, tree.depth + 1 from work_item child join tree on child.parent_id = tree.ado_id where tree.depth < {1}
        )
        """;

    // Every work item under the PBI, at any depth, the deepest first, so that deleting them in this order meets no parent.
    public static Task<List<int>> DescendantIdsAsync(PowerLoomDbContext db, int parentId, CancellationToken cancellation)
    {
        return db.Database.SqlQueryRaw<int>(Tree + " select ado_id as \"Value\" from tree where ado_id <> {0} group by ado_id order by max(depth) desc, ado_id", parentId, DepthLimit).ToListAsync(cancellation);
    }

    // The work items under the PBI, at any depth, that are not in one of the settled states (tracked: the caller changes them).
    public static Task<List<WorkItem>> UnsettledDescendantsAsync(PowerLoomDbContext db, int adoId, IReadOnlyCollection<PipelineStatus> settled, CancellationToken cancellation)
    {
        return Descendants(db, adoId).Where(row => !settled.Contains(row.PipelineStatus)).ToListAsync(cancellation);
    }

    // Which of the PBIs have a work item under them, at any depth, that is not done or closed: one query for all of them.
    public static Task<List<int>> RootsWithUnsettledDescendantAsync(PowerLoomDbContext db, IReadOnlyCollection<int> adoIds, CancellationToken cancellation)
    {
        var roots = adoIds.ToArray();

        return db.Database.SqlQuery<int>($"""
            with recursive below as (
                select ado_id as root, ado_id as id, 0 as depth from work_item where ado_id = any({roots})
                union all
                select below.root, child.ado_id, below.depth + 1 from work_item child join below on child.parent_id = below.id where below.depth < {DepthLimit})
            select distinct below.root as "Value" from below join work_item on work_item.ado_id = below.id
            where below.depth > 0 and work_item.pipeline_status::text not in ('done', 'closed')
            """).ToListAsync(cancellation);
    }

    private static IQueryable<WorkItem> Descendants(PowerLoomDbContext db, int adoId)
    {
        return db.WorkItems.FromSqlRaw(Tree + " select work_item.* from work_item where ado_id in (select ado_id from tree where ado_id <> {0})", adoId, DepthLimit);
    }

    // The work item itself, as the parent a new child or a bug goes under (a child of a child stays where it is put). Null when
    // PowerLoom doesn't have the item.
    public static async Task<ParentPbi?> FindAsync(PowerLoomDbContext db, int adoId, CancellationToken cancellation)
    {
        var row = await db.WorkItems.AsNoTracking().Where(item => item.AdoId == adoId).Select(item => new { item.AdoId, item.Title, item.Vault, item.PipelineStatus }).SingleOrDefaultAsync(cancellation);

        return row is null ? null : new ParentPbi(row.AdoId, row.Title, row.Vault, row.PipelineStatus);
    }

    // A new child starts from its parent's context (user decision 2026-10-09): the parent's skills and repos, so its
    // agents work where the parent's design works.
    public static async Task InheritParentContextAsync(PowerLoomDbContext db, int childId, int parentId, CancellationToken cancellation)
    {
        var parentSkills = await db.WorkItems.AsNoTracking().Where(row => row.AdoId == parentId).Select(row => row.Skills).SingleAsync(cancellation);
        var child = await db.WorkItems.SingleAsync(row => row.AdoId == childId, cancellation);
        var repos = await db.PbiRepos.AsNoTracking().Where(row => row.PbiId == parentId).ToListAsync(cancellation);
        var known = (await db.PbiRepos.AsNoTracking().Where(row => row.PbiId == childId).Select(row => row.RepoId).ToListAsync(cancellation)).ToHashSet();

        if (HasNoSkills(child.Skills))
            child.Skills = parentSkills;

        db.PbiRepos.AddRange(repos.Where(repo => !known.Contains(repo.RepoId)).Select(repo => new PbiRepo { PbiId = childId, RepoId = repo.RepoId, Source = repo.Source }));

        await db.SaveChangesAsync(cancellation);
    }

    // The first run still working on any of the PBIs; null when none is.
    public static Task<RunningRun?> RunningRunOnAnyAsync(PowerLoomDbContext db, List<int> adoIds, CancellationToken cancellation)
    {
        return db.AgentRuns.AsNoTracking().Where(run => run.PbiId != null && adoIds.Contains(run.PbiId.Value) && run.Outcome == RunOutcome.Running).Select(run => new RunningRun(run.Id, run.PbiId!.Value)).FirstOrDefaultAsync(cancellation);
    }

    private static bool HasNoSkills(string skills)
    {
        using var document = JsonDocument.Parse(skills);

        return document.RootElement.ValueKind != JsonValueKind.Array || document.RootElement.GetArrayLength() == 0;
    }
}
