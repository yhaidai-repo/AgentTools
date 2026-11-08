using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.ConfluenceIntegration.Status;

// Configuration shows what a vault with no Confluence settings of its own falls back to; the token stays here. Saved at
// start (PowerLoom's config key `confluence`): the env defaults for the site and the account, and whether the token is
// set. Whoever shows the fallback puts what the old global Settings saved (key `operations`) over them.
public sealed class ConfluenceStatusReporter(IServiceScopeFactory scopes, IOptions<ConfluenceOptions> options) : IHostedService
{
    private const string Key = "confluence";

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var row = await db.Configs.SingleOrDefaultAsync(entry => entry.Key == Key, cancellationToken);

        if (row is null)
            db.Configs.Add(row = new Config { Key = Key, Value = "" });

        row.Value = System.Text.Json.JsonSerializer.Serialize(new { email = NullIfEmpty(options.Value.Email), site = NullIfEmpty(options.Value.Site), tokenSet = !string.IsNullOrWhiteSpace(options.Value.ApiToken) });
        row.UpdatedAt = DateTime.UtcNow;

        await db.SaveChangesAsync(cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    private static string? NullIfEmpty(string value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
