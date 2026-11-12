using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Contracts;

namespace PowerLoom.Infrastructure.Backlog;

// What BacklogFiles asks before it writes: the same root check the renders use (BacklogRootCheck), from a singleton, so that
// no writer can fill a backlog folder that is missing or empty while notes are recorded for it. BacklogFiles has no database
// of its own, hence the scope per question.
public sealed class BacklogRootGuard(IServiceScopeFactory scopes)
{
    public async Task<Outcome<string>> CheckAsync(string vault, CancellationToken cancellation)
    {
        await using var scope = scopes.CreateAsyncScope();

        return await scope.ServiceProvider.GetRequiredService<BacklogRootCheck>().ForMovingAsync(vault, cancellation);
    }
}
