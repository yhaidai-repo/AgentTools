using Microsoft.EntityFrameworkCore;
using Npgsql;
using PowerLoom.Infrastructure.Backlog.Models;
using PowerLoom.Infrastructure.Backlog.Moving.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Infrastructure.Backlog.Moving;

// The one-time step that takes a vault's existing notes into the tree (plan AB stage 2); it runs on every start and does
// nothing once everything is placed. The plan is made and checked first (BacklogMovePlanner); then each step moves a file or
// folder, bytes untouched (no note is rewritten, so encoding and line endings stay), and its stored paths follow. Nothing is
// replaced or deleted: what cannot be placed stays where it is and is logged. A step that fails is logged and left; the steps
// that do not depend on it still run, and the next run plans it again. A backlog folder that is missing or empty while notes
// are recorded for it is not touched at all. The vault's own files (a .git folder, .trash, anything not named by a row) are
// never looked at.
public sealed class BacklogTreeMover(PowerLoomDbContext db, BacklogFiles files, BacklogRelocator relocator, BacklogRootCheck root, ILogger<BacklogTreeMover> logger)
{
    public async Task<BacklogMoveReport> MoveAsync(string vault, CancellationToken cancellation)
    {
        var usable = await root.ForMovingAsync(vault, cancellation);

        if (!usable.Ok)
        {
            logger.LogWarning("backlog {Vault}: {Problem}", vault, usable.Problem.Detail);

            return new BacklogMoveReport(vault, 0, [new BacklogMoveSkip(vault, usable.Problem.Detail)]);
        }

        var plan = new BacklogMovePlanner(await LoadAsync(vault, cancellation), path => ExistsOnDisk(vault, path)).Plan();

        foreach (var skip in plan.Skipped)
            logger.LogWarning("backlog {Vault}: {Path} stays where it is: {Reason}", vault, skip.Path, skip.Reason);

        var moved = await MoveStepsAsync(vault, plan.Steps, cancellation);

        if (plan.Steps.Count > 0 || plan.Skipped.Count > 0)
            logger.LogInformation("backlog {Vault}: {Moved} of {Planned} moves made, {Skipped} left where they are", vault, moved, plan.Steps.Count, plan.Skipped.Count);

        return new BacklogMoveReport(vault, moved, plan.Skipped);
    }

    // A step that depends on a folder step that failed (it starts from or goes to a path under the folder's target) is left too:
    // it was planned for a folder that did not move.
    private async Task<int> MoveStepsAsync(string vault, IReadOnlyList<BacklogMoveStep> steps, CancellationToken cancellation)
    {
        var moved = 0;
        var failedFolders = new List<string>();

        foreach (var step in steps.Where(step => !DependsOn(step, failedFolders)))
        {
            var done = await TryMoveAsync(vault, step, cancellation);

            moved += done ? 1 : 0;

            if (!done && step.Kind == MoveKind.Folder)
                failedFolders.Add(step.To);
        }

        return moved;
    }

    private static bool DependsOn(BacklogMoveStep step, List<string> failedFolders)
    {
        return failedFolders.Any(folder => IsAtOrIn(step.From, folder) || IsAtOrIn(step.To, folder));
    }

    private static bool IsAtOrIn(string path, string folder) => path == folder || path.StartsWith($"{folder}/", StringComparison.Ordinal);

    private async Task<bool> TryMoveAsync(string vault, BacklogMoveStep step, CancellationToken cancellation)
    {
        try
        {
            var done = await ApplyAsync(vault, step, cancellation);

            logger.LogInformation("backlog {Vault}: {Kind} {From} -> {To}: {Outcome}", vault, step.Kind, step.From, step.To, done ? "moved" : "left");

            return done;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or DbUpdateException or NpgsqlException)
        {
            logger.LogError(error, "backlog {Vault}: {Kind} {From} -> {To} failed", vault, step.Kind, step.From, step.To);

            return false;
        }
    }

    private async Task<bool> ApplyAsync(string vault, BacklogMoveStep step, CancellationToken cancellation)
    {
        if (step.DatabaseOnly)
            return await RewriteAsync(step, cancellation);

        return step.Kind switch
        {
            MoveKind.Folder => await MoveThenRewriteAsync(vault, step, relocator.RewriteFolderAsync, cancellation),
            MoveKind.Note => await MoveThenRewriteAsync(vault, step, relocator.RewriteNoteAsync, cancellation),
            MoveKind.Attachment => await MoveThenRewriteAsync(vault, step, relocator.RewriteAttachmentAsync, cancellation),
            _ => files.Move(vault, step.From, step.To) is MoveResult.Moved or MoveResult.AlreadyThere,
        };
    }

    // The file is at the target already: the stored path follows.
    private async Task<bool> RewriteAsync(BacklogMoveStep step, CancellationToken cancellation)
    {
        switch (step.Kind)
        {
            case MoveKind.Folder:
                await relocator.RewriteFolderAsync(step.From, step.To, cancellation);
                break;
            case MoveKind.Note:
                await relocator.RewriteNoteAsync(step.From, step.To, cancellation);
                break;
            default:
                await relocator.RewriteAttachmentAsync(step.From, step.To, cancellation);
                break;
        }

        return true;
    }

    // The stored paths follow only a move that happened (or had happened): never a file or folder that was not there to move.
    private async Task<bool> MoveThenRewriteAsync(string vault, BacklogMoveStep step, Func<string, string, CancellationToken, Task> rewrite, CancellationToken cancellation)
    {
        if (files.Move(vault, step.From, step.To) is not (MoveResult.Moved or MoveResult.AlreadyThere))
            return false;

        await rewrite(step.From, step.To, cancellation);

        return true;
    }

    private bool ExistsOnDisk(string vault, string path)
    {
        try
        {
            return files.Exists(vault, path);
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    private async Task<BacklogMoveData> LoadAsync(string vault, CancellationToken cancellation)
    {
        var inVault = db.WorkItems.AsNoTracking().Where(row => row.Vault == vault);
        var pbis = await inVault.Where(row => row.VaultPath != null).Select(row => new PbiPlace(row.AdoId, row.Title, row.ParentId, row.VaultPath, row.Vault)).ToListAsync(cancellation);
        var items = await ItemsAsync(vault, cancellation);
        var results = await db.RunResults.AsNoTracking().Where(row => row.PbiId != null && inVault.Any(pbi => pbi.AdoId == row.PbiId)).Select(row => new RunResult { Id = row.Id, RunId = row.RunId, TaskId = row.TaskId, PbiId = row.PbiId }).ToListAsync(cancellation);
        var uploads = await db.Attachments.AsNoTracking().Where(row => row.VaultPath != null && row.PbiId != null && inVault.Any(pbi => pbi.AdoId == row.PbiId)).Select(row => new Attachment { Id = row.Id, FileName = row.FileName, ItemId = row.ItemId, PbiId = row.PbiId, VaultPath = row.VaultPath }).ToListAsync(cancellation);
        var flows = await db.FlowExecutions.AsNoTracking().Where(row => row.Vault == vault).ToDictionaryAsync(row => row.Id, row => row.FlowId, cancellation);

        return new BacklogMoveData(pbis, items, results, uploads, flows);
    }

    // The execution comes from its column and the flow id out of the data column in the query, not the data itself.
    private Task<List<MoveItem>> ItemsAsync(string vault, CancellationToken cancellation)
    {
        return db.Database.SqlQuery<MoveItem>($"""
            select id as "Id", kind as "Kind", pbi_id as "PbiId", vault_path as "VaultPath", flow_execution_id as "ExecutionId", data->>'flowId' as "FlowId"
            from local_item where vault = {vault} and pbi_id is not null
            """).ToListAsync(cancellation);
    }
}
