using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Flows;

// The test vault's Azure DevOps settings row: a flow runs for a PBI only when it is enabled and complete. Restored to
// what it was, so the other tests' view of the vault doesn't change.
internal sealed class FlowTestAdo
{
    private static readonly string Key = VaultSettings.KeyOf(PowerLoomHost.Vault, "ado");

    private string? _previous;

    public async Task EnableAsync(PowerLoomDbContext db)
    {
        _previous ??= await GlobalSettings.ReadRawAsync(db, Key, CancellationToken.None);

        await GlobalSettings.SaveAsync(db, Key, new { enabled = true, orgUrl = "https://dev.azure.com/test", project = "Test", team = "Team", user = "user@test.io", pat = "pat" }, CancellationToken.None);
    }

    public async Task SaveAsync(PowerLoomDbContext db, object settings)
    {
        _previous ??= await GlobalSettings.ReadRawAsync(db, Key, CancellationToken.None);

        await GlobalSettings.SaveAsync(db, Key, settings, CancellationToken.None);
    }

    public async Task RestoreAsync(PowerLoomDbContext db)
    {
        await GlobalSettings.DeleteAsync(db, Key, CancellationToken.None);

        if (_previous is not null)
            await db.Configs.AddAsync(new Config { Key = Key, Value = _previous, UpdatedAt = DateTime.UtcNow });

        await db.SaveChangesAsync();
    }
}
