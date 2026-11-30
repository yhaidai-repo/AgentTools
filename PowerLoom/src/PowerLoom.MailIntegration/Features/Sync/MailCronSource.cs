using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.ImportSources;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Vaults;

namespace PowerLoom.MailIntegration.Features.Sync;

// The mail sync runs on the vault's import schedule (user decision 2026-10-06: one switch and cron for what comes in), for the vaults whose
// import is on and that have an enabled, connected mailbox. Needs no Azure DevOps: only the link job does.
public sealed class MailCronSource(IServiceScopeFactory scopes) : ICronSource
{
    public async Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var imports = scope.ServiceProvider.GetRequiredService<ImportSettingsStore>();
        var mail = scope.ServiceProvider.GetRequiredService<MailSettingsStore>();
        var vaults = await db.Vaults.AsNoTracking().Where(vault => vault.RemovedAt == null).Select(vault => vault.Name).ToListAsync(cancellation);
        var entries = new List<CronEntry>();

        foreach (var vault in vaults)
        {
            if (await IsDueToRunAsync(db, mail, vault, cancellation))
                entries.Add(new CronEntry($"mail:{vault}", (await imports.ReadAsync(vault, cancellation)).Cron, new SyncMail(vault), Vault: vault));
        }

        return entries;
    }

    private static async Task<bool> IsDueToRunAsync(PowerLoomDbContext db, MailSettingsStore mail, string vault, CancellationToken cancellation)
    {
        if (!await VaultFeatures.IsOnAsync(db, vault, VaultFeatures.MailSync, cancellation))
            return false;

        return (await mail.ReadAsync(vault, cancellation)).Mailboxes.Any(mailbox => mailbox.Enabled && mailbox.IsConnected);
    }
}
