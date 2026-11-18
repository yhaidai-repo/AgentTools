using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Docs.CodeRules;

// On every start, each connected vault's review rules notes are moved to code rules (ReviewRulesMigration: once per vault, safe to run again).
// The code rules notes then get the "one rule, one place" header line once (CodeRuleHeaderMigration). A vault that can't be written is logged, never a reason to stop PowerLoom.
public sealed class ReviewRulesMigrator(IServiceScopeFactory scopes, ReviewRulesMigration migration, CodeRuleHeaderMigration headers, ILogger<ReviewRulesMigrator> logger) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        foreach (var vault in await ConnectedVaultsAsync(cancellationToken))
            await MigrateAsync(vault, cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    private async Task<List<string>> ConnectedVaultsAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await db.Vaults.AsNoTracking().Where(vault => vault.RemovedAt == null).Select(vault => vault.Name).ToListAsync(cancellation);
    }

    private async Task MigrateAsync(string vault, CancellationToken cancellation)
    {
        try
        {
            var result = await migration.MigrateAsync(vault, cancellation);
            var updated = await headers.MigrateAsync(vault, cancellation);

            if (result.Moved.Count > 0)
                logger.LogInformation("vault {Vault}: review rules moved to code rules ({Notes})", vault, string.Join(", ", result.Moved));

            if (updated.Count > 0)
                logger.LogInformation("vault {Vault}: code rules header line added ({Notes})", vault, string.Join(", ", updated));

            if (result.Left.Count > 0)
                logger.LogWarning("vault {Vault}: review-rules/{Notes} left where it is: code-rules already has a note of that name, so merge the two by hand", vault, string.Join(", review-rules/", result.Left));
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            logger.LogError(error, "vault {Vault}: review rules could not be moved to code rules", vault);
        }
    }
}
