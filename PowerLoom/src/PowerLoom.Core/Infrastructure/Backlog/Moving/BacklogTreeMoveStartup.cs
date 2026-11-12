using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PowerLoom.Persistence;

namespace PowerLoom.Infrastructure.Backlog.Moving;

// Takes every vault's existing notes into the tree on each start (BacklogTreeMover), after the migrations. A vault that fails
// is logged, never a reason to stop PowerLoom: its notes stay where they are and the next start plans them again.
public sealed class BacklogTreeMoveStartup(IServiceScopeFactory scopes, IOptions<BacklogOptions> options, BacklogMoveGate gate, ILogger<BacklogTreeMoveStartup> logger) : IHostedService
{
    // The renders wait for the gate, so it opens whatever happened here: a move that failed is logged and tried again at the
    // next start, and PowerLoom starts anyway.
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        try
        {
            if (options.Value.MoveOnStartup)
                await MoveAllAsync(cancellationToken);
        }
        catch (Exception error)
        {
            logger.LogError(error, "backlog: the move into the tree failed; the notes stay where they are");
        }
        finally
        {
            gate.Open();
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    private async Task MoveAllAsync(CancellationToken cancellation)
    {
        foreach (var vault in await VaultsAsync(cancellation))
            await MoveAsync(vault, cancellation);
    }

    private async Task<List<string>> VaultsAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await db.Vaults.AsNoTracking().Where(vault => vault.RemovedAt == null).Select(vault => vault.Name).ToListAsync(cancellation);
    }

    private async Task MoveAsync(string vault, CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();

        try
        {
            await scope.ServiceProvider.GetRequiredService<BacklogTreeMover>().MoveAsync(vault, cancellation);
        }
        catch (Exception error)
        {
            logger.LogError(error, "backlog {Vault}: the move into the tree failed; the notes stay where they are", vault);
        }
    }
}
