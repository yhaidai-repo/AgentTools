using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Features.SyncPullRequests;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Runs;

namespace PowerLoom.Api.Tests.Ado;

[Collection(PowerLoomCollection.Name)]
public sealed class SyncFailureVisibilityTests(PowerLoomHost host)
{
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(10);

    // The log tool's run filter is `log_entry.run_id`, its vault filter `log_entry.vault`: the entry carries both.
    [Fact]
    public async Task A_sync_that_fails_after_the_ado_retries_keeps_a_failed_run_and_an_error_the_log_tool_reads()
    {
        await ConfigureAsync();

        var ado = host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;
        var unreachable = $"Azure DevOps is unreachable after 4 attempt(s): probe {Guid.NewGuid():N}";

        ado.Outage = new AdoRequestException(0, unreachable);

        var thrown = await Assert.ThrowsAsync<AdoRequestException>(HandleAsync);

        ado.Outage = null;

        Assert.Equal(unreachable, thrown.Message);
        Assert.Equal((RunOutcome.Failed, unreachable), await LastRunAsync());

        var logged = await WaitForLogAsync(unreachable);
        var run = await LastRunRowAsync();

        Assert.Contains("the pull request sync failed", logged.Message);
        Assert.Equal((run.Id, PowerLoomHost.Vault, PowerLoomHost.Vault), (logged.RunId, logged.Vault, run.Input));
    }

    private async Task HandleAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var services = scope.ServiceProvider;

        await SyncPullRequestsHandler.Handle(new SyncPullRequests(PowerLoomHost.Vault), services.GetRequiredService<AdoSettingsStore>(), services.GetRequiredService<IAdoClientFactory>(), services.GetRequiredService<PowerLoomDbContext>(),
            services.GetRequiredService<PullRequestSync>(), services.GetRequiredService<ILogger<SyncPullRequests>>(), CancellationToken.None);
    }

    private async Task<(RunOutcome Outcome, string? Error)> LastRunAsync()
    {
        var run = await LastRunRowAsync();

        return (run.Outcome, run.Error);
    }

    private async Task<AgentRun> LastRunRowAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().AgentRuns.AsNoTracking().Where(row => row.Stage == JobStages.PullRequests).OrderByDescending(row => row.Id).FirstAsync();
    }

    private async Task<LogEntry> WaitForLogAsync(string marker)
    {
        var deadline = DateTime.UtcNow + Wait;

        while (DateTime.UtcNow < deadline)
        {
            using var scope = host.Host.Services.CreateScope();
            var entry = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LogEntries.AsNoTracking().FirstOrDefaultAsync(row => row.Level == "error" && row.Message.Contains(marker));

            if (entry is not null)
                return entry;

            await Task.Delay(100);
        }

        throw new TimeoutException($"no error log entry for {marker}");
    }

    private async Task ConfigureAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<AdoSettingsStore>().SaveAdoAsync(PowerLoomHost.Vault, new AdoSettings { Enabled = true, OrgUrl = "https://dev.azure.com/org", Project = "proj", Team = "Team", User = "sam@x.io", Pat = "token" }, CancellationToken.None);
    }
}
