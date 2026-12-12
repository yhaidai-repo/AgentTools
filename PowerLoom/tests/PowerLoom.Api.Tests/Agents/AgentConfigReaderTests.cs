using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Infrastructure.AgentConfig.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Api.Tests.Agents;

[Collection(PowerLoomCollection.Name)]
public sealed class AgentConfigReaderTests(PowerLoomHost host)
{
    private const string Agent = "config-reader-test-agent";

    [Fact]
    public async Task The_agent_list_is_read_once_per_scope_and_again_in_the_next_one()
    {
        using var scope = host.Host.Services.CreateScope();
        var reader = scope.ServiceProvider.GetRequiredService<AgentConfigReader>();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        try
        {
            var before = await reader.ListAsync(CancellationToken.None);

            await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Agent}, jsonb_build_object('id', {Agent}, 'label', {Agent}, 'enabled', true)) ON CONFLICT (id) DO NOTHING");

            var sameScope = await reader.ListAsync(CancellationToken.None);
            var nextScope = await ListInNewScopeAsync();

            Assert.Same(before, sameScope);
            Assert.DoesNotContain(sameScope, agent => agent.Id == Agent);
            Assert.Contains(nextScope, agent => agent.Id == Agent);
        }
        finally
        {
            await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Agent}");
        }
    }

    private async Task<IReadOnlyList<AgentSummary>> ListInNewScopeAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<AgentConfigReader>().ListAsync(CancellationToken.None);
    }
}
