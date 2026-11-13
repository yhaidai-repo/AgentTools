using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Infrastructure.Backlog.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Infrastructure.Backlog;

// Where things belong in the backlog tree, from what the database knows: a work item's folder follows its parent chain, a
// task's place follows its flow execution. BacklogTree builds the paths; this decides their parts. The one thing it writes
// is the folder of a parent that has no note yet (ReserveAsync); the move to a place is BacklogRelocator's.
public sealed class BacklogLayout(PowerLoomDbContext db)
{
    private const int DepthLimit = 50;

    // The folder the work item belongs in: inside its parent's folder when it has a parent PowerLoom knows, else under pbi/.
    // A folder keeps the slug it was made with, so a renamed work item stays where it is. The parents come from one query.
    public async Task<Outcome<string>> PbiFolderAsync(PbiPlace pbi, CancellationToken cancellation)
    {
        var parents = await ParentsAsync(pbi, cancellation);

        if (!parents.Ok)
            return Outcome<string>.Failure(parents.Problem);

        string? folder = null;

        foreach (var parent in parents.Value)
        {
            var parentFolder = BacklogTree.PbiFolderFor(folder, parent.AdoId, SlugOf(parent), ExistingFolderOf(parent));

            if (!parentFolder.Ok)
                return parentFolder;

            await ReserveAsync(parent, parentFolder.Value, cancellation);
            folder = parentFolder.Value;
        }

        return BacklogTree.PbiFolderFor(folder, pbi.AdoId, SlugOf(pbi), ExistingFolderOf(pbi));
    }

    public async Task<PbiPlaces> PlacesAsync(string pbiFolder, IReadOnlyList<LocalItem> items, CancellationToken cancellation)
    {
        var executions = items.Select(item => FlowTasks.ExecutionIdOf(item.Data)).OfType<string>().Distinct().ToList();
        var flows = await db.FlowExecutions.AsNoTracking().Where(execution => executions.Contains(execution.Id)).ToDictionaryAsync(execution => execution.Id, execution => execution.FlowId, cancellation);

        return new PbiPlaces(pbiFolder, flows);
    }

    // A task without a PBI is at the root of tasks/.
    public static Outcome<string> TaskOnlyNote(LocalItem item) => BacklogTree.Check(BacklogTree.TaskNote(BacklogTree.TaskRoot, item.Id));

    // The work item's parents, topmost first: one recursive query, stopped at the depth limit. A loop is refused.
    private async Task<Outcome<List<PbiPlace>>> ParentsAsync(PbiPlace pbi, CancellationToken cancellation)
    {
        if (pbi.ParentId is null)
            return Outcome<List<PbiPlace>>.Success([]);

        var chain = await db.Database.SqlQuery<PbiPlace>($"""
            with recursive chain as (
                select ado_id, title, parent_id, vault_path, vault, 1 as depth from work_item where ado_id = {pbi.ParentId} and vault = {pbi.Vault}
                union all
                select work_item.ado_id, work_item.title, work_item.parent_id, work_item.vault_path, work_item.vault, chain.depth + 1
                from work_item join chain on work_item.ado_id = chain.parent_id where work_item.vault = {pbi.Vault} and chain.depth < {DepthLimit})
            select ado_id as "AdoId", title as "Title", parent_id as "ParentId", vault_path as "VaultPath", vault as "Vault" from chain order by depth desc
            """).ToListAsync(cancellation);

        var isLoop = chain.Select(parent => parent.AdoId).Append(pbi.AdoId).Distinct().Count() != chain.Count + 1;

        if (isLoop || chain.Count >= DepthLimit)
            return Outcome<List<PbiPlace>>.Failure(Problem.Invalid($"PBI-{pbi.AdoId}'s parents loop or nest deeper than {DepthLimit} levels."));

        return Outcome<List<PbiPlace>>.Success(chain);
    }

    // A parent's folder is decided once its first child needs it, not when its own note is first written: a title that changes
    // in between must not give the parent another folder than the one its child is already in.
    private async Task ReserveAsync(PbiPlace parent, string folder, CancellationToken cancellation)
    {
        if (parent.VaultPath is not null)
            return;

        var note = BacklogTree.PbiNote(folder, parent.AdoId);

        await db.WorkItems.Where(row => row.AdoId == parent.AdoId && row.VaultPath == null).ExecuteUpdateAsync(set => set.SetProperty(row => row.VaultPath, note), cancellation);
    }

    private static string? ExistingFolderOf(PbiPlace pbi) => pbi.VaultPath is null ? null : BacklogTree.FolderOf(pbi.VaultPath);

    private static string SlugOf(PbiPlace pbi)
    {
        var stored = pbi.VaultPath is null ? null : BacklogTree.SlugOf(BacklogTree.FolderOf(pbi.VaultPath));

        return stored ?? BacklogTree.Slug(pbi.Title);
    }
}
