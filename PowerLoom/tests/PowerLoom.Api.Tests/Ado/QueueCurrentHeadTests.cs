using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Features.SyncPullRequests;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Api.Tests.Persistence;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Contracts;
using PowerLoom.Domain.Reviews;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Reviews;

namespace PowerLoom.Api.Tests.Ado;

[Collection(PowerLoomCollection.Name)]
public sealed class QueueCurrentHeadTests(PowerLoomHost host)
{
    private const int Moved = 981001;
    private const int Unchanged = 981002;
    private const int Unreachable = 981003;
    private const int Unlisted = 981004;
    private const int Unknown = 981005;
    private const int OtherProject = 981010;
    private const int Completed = 981011;
    private const int Silent = 981012;
    private const int Refused = 981013;

    [Fact]
    public async Task A_head_that_moved_in_ado_is_stored_like_the_sync_does_and_the_review_pins_it()
    {
        await ConfigureAsync();
        await SeedAsync(Moved, PullRequestOrigin.Sync, "old1");
        Ado().PullRequests = [AdoPr(Moved, "new2")];
        Ado().Details[Moved] = new AdoPullRequestDetails(3, [51001]);

        var queued = await QueueAsync(Moved);
        var row = await RowAsync(Moved);

        Assert.True(queued.Ok);
        Assert.Equal("new2", await PinnedCommitAsync(queued.Value.TaskId));
        Assert.Equal(("new2", 3, "[51001]", true), (row.SourceCommit, row.Iteration, row.WorkItemIds, row.IsListed));
        Assert.Contains("moved from old1 to new2", queued.Value.Note);
    }

    [Fact]
    public async Task A_head_that_did_not_move_queues_on_the_stored_commit_with_no_note()
    {
        await ConfigureAsync();
        await SeedAsync(Unchanged, PullRequestOrigin.User, "same1");
        Ado().PullRequests = [AdoPr(Unchanged, "same1")];

        var queued = await QueueAsync(Unchanged);

        Assert.True(queued.Ok);
        Assert.Equal("same1", await PinnedCommitAsync(queued.Value.TaskId));
        Assert.Null(queued.Value.Note);
    }

    [Fact]
    public async Task With_ado_unreachable_the_review_queues_on_the_stored_commit_and_the_note_says_so()
    {
        await ConfigureAsync();
        await SeedAsync(Unreachable, PullRequestOrigin.Sync, "stored1");
        Ado().PullRequests = [AdoPr(Unreachable, "newer")];
        Ado().Outage = new AdoRequestException(0, "Azure DevOps is unreachable after 4 attempt(s): no route to host");

        var queued = await QueueAsync(Unreachable);

        Ado().Outage = null;

        Assert.True(queued.Ok);
        Assert.Equal("stored1", await PinnedCommitAsync(queued.Value.TaskId));
        Assert.Equal("stored1", (await RowAsync(Unreachable)).SourceCommit);
        Assert.StartsWith("ADO unreachable", queued.Value.Note);
        Assert.Contains("queued on stored1 from the last sync at", queued.Value.Note);
    }

    [Fact]
    public async Task A_closed_review_whose_head_moved_is_reopened_on_the_new_head_and_stays_unlisted()
    {
        await ConfigureAsync();
        await SeedAsync(Unlisted, PullRequestOrigin.Sync, "old1", listed: false);
        Ado().PullRequests = [AdoPr(Unlisted, "new2")];

        var queued = await QueueAsync(Unlisted);
        var row = await RowAsync(Unlisted);

        Assert.True(queued.Ok);
        Assert.Equal(("new2", false), (row.SourceCommit, row.IsListed));
        Assert.Equal("new2", await PinnedCommitAsync(queued.Value.TaskId));
    }

    [Fact]
    public async Task A_pull_request_ado_no_longer_knows_queues_on_the_stored_commit_and_says_so()
    {
        await ConfigureAsync();
        await SeedAsync(Unknown, PullRequestOrigin.Sync, "kept1");
        Ado().PullRequests = [];

        var queued = await QueueAsync(Unknown);

        Assert.True(queued.Ok);
        Assert.Equal("kept1", await PinnedCommitAsync(queued.Value.TaskId));
        Assert.Contains("doesn't know this pull request", queued.Value.Note);
    }

    [Fact]
    public async Task A_repo_of_another_ado_project_is_asked_in_its_own_project()
    {
        await ConfigureAsync();
        await SeedAsync(OtherProject, PullRequestOrigin.Sync, "old1", repoId: "review-repair-zz");
        await AddRepoAsync("review-repair-zz", "OtherProj");
        Ado().PullRequests = [AdoPr(OtherProject, "new2", repoId: "review-repair-zz")];
        Factory().Connections.Clear();

        var queued = await QueueAsync(OtherProject);

        Assert.True(queued.Ok);
        Assert.Equal("new2", await PinnedCommitAsync(queued.Value.TaskId));
        Assert.Equal("OtherProj", Factory().Connections.Last().Project);
    }

    [Theory]
    [InlineData("completed")]
    [InlineData("abandoned")]
    public async Task A_pull_request_that_is_no_longer_active_is_not_mirrored_relisted_or_queued(string status)
    {
        var id = status == "completed" ? Completed : Completed + 100;

        await ConfigureAsync();
        await SeedAsync(id, PullRequestOrigin.Sync, "old1", listed: false);
        Ado().PullRequests = [AdoPr(id, "new2", status)];

        var queued = await QueueAsync(id);
        var row = await RowAsync(id);

        Assert.False(queued.Ok);
        Assert.Contains($"was {status} in Azure DevOps", queued.Problem.Detail);
        Assert.Equal(("old1", false), (row.SourceCommit, row.IsListed));
        Assert.Empty(await TasksOfAsync(id));
    }

    [Fact]
    public async Task An_ado_that_never_answers_is_given_up_on_within_the_deadline_and_the_review_queues_on_the_stored_commit()
    {
        await ConfigureAsync();
        await SeedAsync(Silent, PullRequestOrigin.Sync, "stored1");
        Ado().HangPullRequestReads = true;

        var started = DateTime.UtcNow;
        var queued = await QueueAsync(Silent);
        var took = DateTime.UtcNow - started;

        Ado().HangPullRequestReads = false;

        Assert.True(queued.Ok);
        Assert.True(took < PullRequestHeads.Deadline + TimeSpan.FromSeconds(5), $"took {took}");
        Assert.Equal("stored1", await PinnedCommitAsync(queued.Value.TaskId));
        Assert.StartsWith("ADO unreachable: no answer within", queued.Value.Note);
    }

    [Fact]
    public async Task A_refused_token_is_worded_as_such_and_not_as_unreachable()
    {
        await ConfigureAsync();
        await SeedAsync(Refused, PullRequestOrigin.Sync, "stored1");
        Ado().Outage = new AdoRequestException(401, "TF400813: not authorized");

        var queued = await QueueAsync(Refused);

        Ado().Outage = null;

        Assert.True(queued.Ok);
        Assert.StartsWith("ADO refused the token", queued.Value.Note);
    }

    [Theory]
    [InlineData(981006, PullRequestOrigin.Local)]
    [InlineData(981007, PullRequestOrigin.LocalRepo)]
    [InlineData(981008, PullRequestOrigin.Github)]
    public async Task A_review_without_an_ado_pull_request_is_not_checked(int prId, string origin)
    {
        await ConfigureAsync();
        await SeedAsync(prId, origin, "branch1");
        Ado().PullRequests = [AdoPr(prId, "elsewhere")];
        Ado().Outage = new AdoRequestException(0, "must not be asked");

        var queued = await QueueAsync(prId);

        Ado().Outage = null;

        Assert.True(queued.Ok);
        Assert.Equal("branch1", await PinnedCommitAsync(queued.Value.TaskId));
        Assert.Null(queued.Value.Note);
        Assert.Equal("branch1", (await RowAsync(prId)).SourceCommit);
    }

    private FakeAdoClient Ado() => host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;

    private async Task<Outcome<QueuedReview>> QueueAsync(int prId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await ReviewQueueing.QueueAtCurrentHeadAsync(db, scope.ServiceProvider.GetRequiredService<IPullRequestHeads>(), prId, CancellationToken.None);
    }

    private FakeAdoClientFactory Factory() => host.Host.Services.GetRequiredService<FakeAdoClientFactory>();

    private async Task AddRepoAsync(string id, string project)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.Repos.Add(new Repo { Id = id, AdoProject = project, Name = project, RemoteUrl = "https://x", Vault = PowerLoomHost.Vault });

        await db.SaveChangesAsync();
    }

    private async Task<List<LocalItem>> TasksOfAsync(int prId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await ReviewTasks.Of(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), prId).AsNoTracking().ToListAsync();
    }

    private async Task SeedAsync(int prId, string origin, string commit, bool listed = true, string repoId = "review-repair")
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var pr = ReviewFixSeed.Pr(db, prId, PowerLoomHost.Vault);

        pr.Origin = origin;
        pr.RepoId = repoId;
        pr.SourceCommit = commit;
        pr.IsListed = listed;
        pr.SyncedAt = DateTime.UtcNow.AddHours(-1);

        await db.SaveChangesAsync();
    }

    private async Task<PullRequest> RowAsync(int prId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().PullRequests.AsNoTracking().SingleAsync(row => row.Id == prId);
    }

    private async Task<string> PinnedCommitAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var data = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().Where(item => item.Id == taskId).Select(item => item.Data).SingleAsync();

        return JsonDocument.Parse(data!).RootElement.GetProperty("commit").GetString()!;
    }

    private async Task ConfigureAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<AdoSettingsStore>().SaveAdoAsync(PowerLoomHost.Vault, new AdoSettings { Enabled = true, OrgUrl = "https://dev.azure.com/org", Project = "proj", Team = "Team", User = "sam@x.io", Pat = "token" }, CancellationToken.None);
    }

    private static AdoPullRequest AdoPr(int id, string commit, string? status = null, string repoId = "review-repair")
    {
        return new AdoPullRequest(id, repoId, "Test", $"PR {id}", null, false, "pat@x.io", "refs/heads/test", "refs/heads/main", commit, "t1", ["sam@x.io"], "2026-10-01T10:00:00Z", "https://example.invalid", status);
    }
}
