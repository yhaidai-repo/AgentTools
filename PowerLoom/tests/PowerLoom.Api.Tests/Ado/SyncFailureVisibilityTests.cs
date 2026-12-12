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
using PowerLoom.Persistence.Reviews;
using PowerLoom.Persistence.Runs;
using PowerLoom.Persistence.Settings;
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

    private const int DetailsPr = 7_200_001;
    private const int CommentsPr = 7_200_002;
    private const int BranchPr = 7_200_003;

    [Fact]
    public async Task An_unreachable_ado_on_the_details_read_fails_the_run_and_stores_nothing()
    {
        await ConfigureAsync();

        var ado = Ado();

        ado.PullRequests = [PullRequestOf(DetailsPr)];
        ado.DetailsOutage = Outage("details");

        await RunFailingAsync(ado, DetailsPr);

        Assert.False(await StoredAsync(DetailsPr));
        await ForgetAsync(DetailsPr);
    }

    [Fact]
    public async Task An_unreachable_ado_on_the_comment_read_fails_the_run_and_leaves_the_review_as_it_was()
    {
        await ConfigureAsync();

        var ado = Ado();

        ado.PullRequests = [PullRequestOf(CommentsPr)];
        ado.Threads[CommentsPr] = [];

        await HandleAsync();
        await MarkReviewedAsync(CommentsPr);

        ado.CommentsOutage = Outage("comments");

        await RunFailingAsync(ado, CommentsPr);

        Assert.True(await StoredAsync(CommentsPr));
        await ForgetAsync(CommentsPr);
    }

    [Fact]
    public async Task An_unreachable_ado_on_the_branch_pull_request_list_fails_the_run_and_keeps_the_branch_review_listed()
    {
        await ConfigureAsync();
        await SeedBranchReviewAsync();

        var ado = Ado();

        ado.PullRequests = [];
        ado.BranchPullRequestsOutage = Outage("branch");

        await RunFailingAsync(ado, BranchPr);

        Assert.Contains(BranchPr, await ListedPullRequestsAsync());
        await ForgetAsync(BranchPr);
    }

    private FakeAdoClient Ado() => host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;

    private static AdoRequestException Outage(string read) => new(0, $"unreachable {read} {Guid.NewGuid():N}");

    private static AdoPullRequest PullRequestOf(int id)
    {
        return new AdoPullRequest(id, "r-outage", "Outage.Repo", "PR", null, false, "sam@x.io", $"refs/heads/outage-{id}", "refs/heads/main", "c1", "t1", [], "2026-12-01T10:00:00Z", $"https://x/pr/{id}", "active");
    }

    private async Task RunFailingAsync(FakeAdoClient ado, int prId)
    {
        var before = await ListedPullRequestsAsync();

        try
        {
            await HandleAsync();
        }
        finally
        {
            ado.PullRequests = [];
            ado.Threads.Remove(prId);
            ado.DetailsOutage = null;
            ado.CommentsOutage = null;
            ado.BranchPullRequestsOutage = null;
        }

        Assert.Equal(RunOutcome.Failed, (await LastRunAsync()).Outcome);
        Assert.Equal(before, await ListedPullRequestsAsync());
    }

    private async Task<bool> StoredAsync(int prId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().PullRequests.AnyAsync(row => row.Id == prId);
    }

    private async Task MarkReviewedAsync(int prId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().CodeReviews.Where(review => review.PrId == prId).ExecuteUpdateAsync(set => set.SetProperty(review => review.ReviewedAt, DateTime.UtcNow.AddHours(-1)).SetProperty(review => review.ReviewedCommit, "c1"));
        await VaultSettings.SaveAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), PowerLoomHost.Vault, PullRequestSync.CommentsSeededSetting, true, CancellationToken.None);
    }

    private async Task SeedBranchReviewAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.PullRequests.Add(new PullRequest { Id = BranchPr, Vault = PowerLoomHost.Vault, RepoId = "r-outage", RepoName = "Outage.Repo", Title = "Branch", SourceRef = $"refs/heads/outage-{BranchPr}", TargetRef = "refs/heads/main", SourceCommit = "c1", WorkItemIds = "[]", Url = "https://x/branch", IsListed = true, Iteration = 1, Origin = PullRequestOrigin.Local, SyncedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
    }

    private async Task ForgetAsync(int prId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.CodeReviews.Where(review => review.PrId == prId).ExecuteDeleteAsync();
        await db.PullRequests.Where(row => row.Id == prId).ExecuteDeleteAsync();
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
            new Envelope(message) { SentAt = services.GetRequiredService<TimeProvider>().GetUtcNow() }, services.GetRequiredService<AdoRunLog>(), services.GetRequiredService<PullRequestSync>(), services.GetRequiredService<ILogger<SyncPullRequests>>(), CancellationToken.None);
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
