using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;

namespace PowerLoom.Api.Tests;

// Holds a transaction-level advisory lock on a key, as another writer in the middle of its own work would, so a test can see that
// the code under test waits for the lock (a lock-less version runs at once) and goes on when it is released.
public sealed class HeldAdvisoryLock : IAsyncDisposable
{
    private static readonly TimeSpan WaitFor = TimeSpan.FromSeconds(2);

    private readonly IServiceScope _scope;
    private readonly IDbContextTransaction _transaction;

    private HeldAdvisoryLock(IServiceScope scope, IDbContextTransaction transaction)
    {
        _scope = scope;
        _transaction = transaction;
    }

    public static async Task<HeldAdvisoryLock> TakeAsync(PowerLoomHost host, string key)
    {
        var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var transaction = await db.Database.BeginTransactionAsync();

        await db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({key}, 0))");

        return new HeldAdvisoryLock(scope, transaction);
    }

    public static async Task<bool> StaysWaitingAsync(Task work) => await Task.WhenAny(work, Task.Delay(WaitFor)) != work;

    public Task ReleaseAsync() => _transaction.CommitAsync();

    public async ValueTask DisposeAsync()
    {
        await _transaction.DisposeAsync();
        _scope.Dispose();
    }
}
