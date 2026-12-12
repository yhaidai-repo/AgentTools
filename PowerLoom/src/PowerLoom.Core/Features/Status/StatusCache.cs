using System.Collections.Concurrent;
using PowerLoom.Features.Status.Models;

namespace PowerLoom.Features.Status;

// The status of one vault (or of everything: key "") is read once per `ttl`, however many dashboards and tabs ask: concurrent callers
// share one read. A read that fails isn't kept. A ttl of zero reads every time.
public sealed class StatusCache(IServiceScopeFactory scopes, TimeProvider clock, TimeSpan ttl)
{
    public const string SecondsSetting = "Status:CacheSeconds";
    public const int DefaultSeconds = 5;

    private const int MostKeys = 100;

    private readonly ConcurrentDictionary<string, CachedStatus> _statuses = new();

    public static TimeSpan TtlFrom(IConfiguration configuration) => TimeSpan.FromSeconds(Math.Max(0, configuration.GetValue(SecondsSetting, DefaultSeconds)));

    public async Task<SystemStatus> ReadAsync(string? vault, CancellationToken cancellation)
    {
        if (ttl <= TimeSpan.Zero)
        {
            return await ReadFreshAsync(vault, cancellation);
        }

        var key = vault ?? "";
        var cached = _statuses.AddOrUpdate(key, _ => Start(vault), (_, current) => IsFresh(current) ? current : Start(vault));

        try
        {
            return await cached.Read.Value.WaitAsync(cancellation);
        }
        catch (Exception) when (cached.Read.Value.IsFaulted)
        {
            _statuses.TryRemove(new KeyValuePair<string, CachedStatus>(key, cached));

            throw;
        }
        finally
        {
            DropStale();
        }
    }

    private CachedStatus Start(string? vault) => new(clock.GetUtcNow(), new Lazy<Task<SystemStatus>>(() => ReadFreshAsync(vault, CancellationToken.None)));

    private bool IsFresh(CachedStatus cached) => clock.GetUtcNow() - cached.StartedAt < ttl;

    private async Task<SystemStatus> ReadFreshAsync(string? vault, CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var reader = scope.ServiceProvider.GetRequiredService<SystemStatusReader>();

        return await reader.ReadAsync(vault, cancellation);
    }

    // The vault comes from the request, so the keys are bounded: past the limit the expired ones go.
    private void DropStale()
    {
        if (_statuses.Count <= MostKeys)
        {
            return;
        }

        foreach (var entry in _statuses.Where(entry => !IsFresh(entry.Value)))
        {
            _statuses.TryRemove(entry);
        }
    }
}
