using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Vaults.WorkHours;

// The time zone each vault saved in its Work hours (null: none saved), the one place the cleanup and the vault review read it from.
public static class VaultZones
{
    public static Task<List<VaultZone>> ReadAsync(PowerLoomDbContext db, CancellationToken cancellation) =>
        db.Database.SqlQuery<VaultZone>($"""
            select v.name as "Vault", c.value->>'timeZone' as "TimeZone"
            from vault v
            left join config c on c.key = 'vault:' || v.name || ':' || {WorkHoursSettingsStore.SettingsKey}
            where v.removed_at is null
            order by v.name
            """).ToListAsync(cancellation);
}
