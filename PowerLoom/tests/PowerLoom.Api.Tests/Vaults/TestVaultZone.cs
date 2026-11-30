using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;

namespace PowerLoom.Api.Tests.Vaults;

// The Work hours zone of the test vault, chosen the way the user does (a saved zone is always kept, UTC included); ResetAsync takes the
// choice back, so the vault is read in the PC's zone again.
public static class TestVaultZone
{
    public static async Task SetAsync(PowerLoomHost host, string zone, string vault = PowerLoomHost.Vault)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var key = KeyOf(vault);
        var value = $$"""{"timeZone":"{{zone}}","days":[1,2,3,4,5],"start":"09:00","end":"17:00","chosen":true}""";

        await db.Database.ExecuteSqlAsync($"INSERT INTO config (key, value) VALUES ({key}, {value}::jsonb) ON CONFLICT (key) DO UPDATE SET value = excluded.value");
    }

    public static async Task ResetAsync(PowerLoomHost host, string vault = PowerLoomHost.Vault)
    {
        using var scope = host.Host.Services.CreateScope();
        var key = KeyOf(vault);

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.ExecuteSqlAsync($"DELETE FROM config WHERE key = {key}");
    }

    private static string KeyOf(string vault) => $"vault:{vault}:workHours";
}
