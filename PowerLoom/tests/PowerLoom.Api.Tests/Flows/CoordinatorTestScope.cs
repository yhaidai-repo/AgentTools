using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;

namespace PowerLoom.Api.Tests.Flows;

// A service scope of the test host with its database context, disposed together.
internal sealed class CoordinatorTestScope(AsyncServiceScope scope) : IAsyncDisposable
{
    public IServiceProvider Services => scope.ServiceProvider;

    public PowerLoomDbContext Db { get; } = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

    public ValueTask DisposeAsync() => scope.DisposeAsync();
}
