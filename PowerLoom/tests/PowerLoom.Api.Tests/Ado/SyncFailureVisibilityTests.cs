using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Features.SyncPbis;
using PowerLoom.AdoIntegration.Features.SyncPullRequests;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Runs;
using Wolverine;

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

        await HandleAsync();

        ado.Outage = null;

        Assert.Equal((RunOutcome.Failed, unreachable), await LastRunAsync());

        var logged = await WaitForLogAsync(unreachable);
        var run = await LastRunRowAsync();

        Assert.Contains("the pull request sync failed", logged.Message);
        Assert.Equal((run.Id, PowerLoomHost.Vault, PowerLoomHost.Vault), (logged.RunId, logged.Vault, run.Input));
    }

    [Theory]
    [InlineData("details")]
    [InlineData("comments")]
    [InlineData("branch")]
    public async Task An_unreachable_ado_fails_the_pull_request_run_and_changes_nothing(string failing)
    {
        await ConfigureAsync();

        var ado = host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;
        var outage = new AdoRequestException(0, $"unreachable {failing} {Guid.NewGuid():N}");
        var before = await ListedPullRequestsAsync();

        ado.PullRequests = [new AdoPullRequest(7_200_001, "r-outage", "Outage.Repo", "PR", null, false, "sam@x.io", "refs/heads/outage-branch", "refs/heads/main", "c1", "t1", [], "2026-12-01T10:00:00Z", "https://x/pr/7200001", "active", null)];
        ado.DetailsOutage = failing == "details" ? outage : null;
        ado.CommentsOutage = failing == "comments" ? outage : null;
        ado.BranchPullRequestsOutage = failing == "branch" ? outage : null;

        try
        {
            await HandleAsync();
        }
        finally
        {
            ado.PullRequests = [];
            ado.DetailsOutage = null;
            ado.CommentsOutage = null;
            ado.BranchPullRequestsOutage = null;
        }

        Assert.Equal(RunOutcome.Failed, (await LastRunAsync()).Outcome);
        Assert.Equal(before, await ListedPullRequestsAsync());
    }

    private async Task<List<int>> ListedPullRequestsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().PullRequests.AsNoTracking().Where(row => row.IsListed).Select(row => row.Id).OrderBy(id => id).ToListAsync();
    }

    private async Task HandleAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var services = scope.ServiceProvider;

        var message = new SyncPullRequests(PowerLoomHost.Vault);

        await SyncPullRequestsHandler.Handle(message, services.GetRequiredService<AdoSettingsStore>(), services.GetRequiredService<IAdoClientFactory>(), services.GetRequiredService<PowerLoomDbContext>(),
            new Envelope(message) { SentAt = DateTimeOffset.UtcNow }, services.GetRequiredService<AdoRunLog>(), services.GetRequiredService<PullRequestSync>(), services.GetRequiredService<ILogger<SyncPullRequests>>(), CancellationToken.None);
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
