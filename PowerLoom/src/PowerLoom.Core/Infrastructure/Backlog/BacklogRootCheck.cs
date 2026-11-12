using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Persistence;

namespace PowerLoom.Infrastructure.Backlog;

// Whether a vault's backlog folder can be trusted to be the real one. A folder that is missing or empty while PowerLoom has
// notes recorded in it is most likely a mount that is not there (a disk not attached, a share not connected): writing then
// would fill it with fresh notes beside the real ones that come back with the mount, and the move would point the database
// at files that are not there. A vault with no notes recorded yet has nothing to lose, so its first note may create the folder.
public sealed class BacklogRootCheck(PowerLoomDbContext db, BacklogFiles files, BacklogMoveGate gate)
{
    private const string TasksPrefix = "tasks/";

    // For a render: waits for the move at start to finish, then checks.
    public async Task<Outcome<string>> ForWritingAsync(string vault, CancellationToken cancellation)
    {
        await gate.WaitAsync(cancellation);

        return await ForMovingAsync(vault, cancellation);
    }

    public async Task<Outcome<string>> ForMovingAsync(string vault, CancellationToken cancellation)
    {
        if (files.HasContent(vault) || !await HasNotesRecordedAsync(vault, cancellation))
            return Outcome<string>.Success(vault);

        return Outcome<string>.Failure(Problem.Conflict($"The backlog folder of vault {vault} is missing or empty, but PowerLoom has notes recorded in it: it may not be mounted. Nothing was written or moved."));
    }

    private async Task<bool> HasNotesRecordedAsync(string vault, CancellationToken cancellation)
    {
        var hasPbiNotes = await db.WorkItems.AsNoTracking().AnyAsync(row => row.Vault == vault && row.VaultPath != null, cancellation);

        return hasPbiNotes || await db.LocalItems.AsNoTracking().AnyAsync(row => row.Vault == vault && row.VaultPath != null && row.VaultPath.StartsWith(TasksPrefix), cancellation);
    }
}
