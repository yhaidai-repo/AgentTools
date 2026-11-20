using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Features.Reviews.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using PowerLoom.Persistence.Reviews;
using System.Net;

namespace PowerLoom.Api.Tests.Reviews;

// A review with no pull request reviews its PBI's work branch in the runner's clone (origin runner): the branch-review run output finds or adds that review.
[Collection(PowerLoomCollection.Name)]
public sealed class BranchReviewTests(PowerLoomHost host)
{
    private const string RepoName = "BranchReviewRepo";
    private const int Pbi = 74701;
    private const string TaskId = "XT-74701-001";
    private const string Branch = "feature/74701-orders";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    [Fact]
    public async Task Asking_for_the_branch_review_twice_finds_the_same_review_and_adds_one_row_of_origin_runner()
    {
        await SeedAsync();

        var first = await PostAsync(Payload(branch: "feature/74701-twice"));
        var again = await PostAsync(Payload(branch: "feature/74701-twice", branchHead: "c"));
        var prId = first.GetProperty("prId").GetInt32();
        var row = await RowAsync(prId);
        var rows = await DbAsync(db => db.PullRequests.CountAsync(entry => entry.Origin == PullRequestOrigin.Runner && entry.SourceRef == $"refs/heads/feature/74701-twice"));

        Assert.True(first.GetProperty("added").GetBoolean());
        Assert.False(again.GetProperty("added").GetBoolean());
        Assert.Equal(prId, again.GetProperty("prId").GetInt32());
        Assert.Equal(1, rows);
        Assert.Equal((PullRequestOrigin.Runner, "refs/heads/feature/74701-twice", "refs/heads/develop", $"[{Pbi}]"), (row.Origin, row.SourceRef, row.TargetRef, row.WorkItemIds));
        Assert.Equal((Sha('b'), Sha('a'), "", true), (row.SourceCommit, row.TargetCommit, row.Url, row.IsListed));
        Assert.True(PullRequestOrigin.IsBranchReview(row.Origin));
        Assert.NotNull(row.CodeReview);

        var data = JsonDocument.Parse((await DbAsync(db => db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == TaskId))).Data!).RootElement;

        Assert.Equal((prId, Sha('c'), RepoName), (data.GetProperty("prId").GetInt32(), data.GetProperty("commit").GetString(), data.GetProperty("repos")[0].GetString()));
    }

    [Fact]
    public async Task Another_branch_of_the_repo_is_another_review()
    {
        await SeedAsync();

        var first = await PostAsync(Payload(branch: "feature/74701-first"));
        var other = await PostAsync(Payload(branch: "feature/74701-other"));

        Assert.NotEqual(first.GetProperty("prId").GetInt32(), other.GetProperty("prId").GetInt32());
    }

    [Fact]
    public async Task Two_asks_at_once_for_the_same_branch_add_one_review()
    {
        await SeedAsync();

        var asks = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => PostAsync(Payload(branch: "feature/74701-parallel", taskId: "XT-without-a-row"))));
        var rows = await DbAsync(db => db.PullRequests.CountAsync(entry => entry.Origin == PullRequestOrigin.Runner && entry.SourceRef == "refs/heads/feature/74701-parallel"));

        Assert.Equal(1, rows);
        Assert.Single(asks.Select(ask => ask.GetProperty("prId").GetInt32()).Distinct());
        Assert.Equal(1, asks.Count(ask => ask.GetProperty("added").GetBoolean()));
    }

    [Fact]
    public async Task A_reused_review_follows_a_new_base_and_keeps_the_head_the_last_review_recorded()
    {
        await SeedAsync();

        var prId = (await PostAsync(Payload(branch: "feature/74701-base", taskId: "XT-without-a-row"))).GetProperty("prId").GetInt32();
        var runId = await SeedRunAsync();

        await PostReviewCommentsAsync(runId, "base-1", prId, Sha('c'));

        var again = await PostAsync(Payload(branch: "feature/74701-base", branchHead: "d", baseBranch: "release/9", baseHead: 'e', taskId: "XT-without-a-row"));
        var row = await RowAsync(prId);

        Assert.Equal(prId, again.GetProperty("prId").GetInt32());
        Assert.Equal(("refs/heads/release/9", Sha('e'), Sha('c')), (row.TargetRef, row.TargetCommit, row.SourceCommit));
    }

    [Fact]
    public async Task A_runner_review_queues_a_review_task_without_Azure_DevOps()
    {
        await SeedAsync();

        var prId = (await PostAsync(Payload(branch: "feature/74701-queued", taskId: "XT-without-a-row"))).GetProperty("prId").GetInt32();
        var queued = await host.Host.PostJson(new ReviewIds([prId]), "/api/reviews/queue").Receive<ReviewsResult>();

        Assert.True(queued!.Done.Count == 1, string.Join(";", queued.Refused));

        var task = await DbAsync(db => db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == queued.Done[0].Value));

        Assert.Equal(prId, JsonDocument.Parse(task.Data!).RootElement.GetProperty("prId").GetInt32());
    }

    [Fact]
    public async Task A_branch_that_is_only_on_the_PC_is_still_refused_at_queue_time()
    {
        await SeedAsync();

        var prId = await DbAsync(async db =>
        {
            var id = await db.Database.SqlQueryRaw<int>("select nextval('local_pr_id')::int as \"Value\"").SingleAsync();

            db.PullRequests.Add(new PullRequest { Id = id, Vault = PowerLoomHost.Vault, Origin = PullRequestOrigin.Pc, RepoId = "r-" + RepoName, RepoName = RepoName, Title = "Branch pc", SourceRef = "refs/heads/pc-only", TargetRef = "refs/heads/develop", SourceCommit = "p1", WorkItemIds = "[]", Url = "", IsListed = true, Iteration = 1 });
            db.CodeReviews.Add(new CodeReview { PrId = id });
            await db.SaveChangesAsync();

            return id;
        });
        var queued = await host.Host.PostJson(new ReviewIds([prId]), "/api/reviews/queue").Receive<ReviewsResult>();

        Assert.Empty(queued!.Done);
        Assert.Single(queued.Refused);
    }

    [Fact]
    public async Task A_repo_that_is_not_enabled_a_branch_that_is_its_own_base_and_a_PBI_of_another_vault_are_refused()
    {
        await SeedAsync();

        await RefuseAsync(Payload(repo: "NoSuchRepo"), HttpStatusCode.NotFound);
        await RefuseAsync(Payload(branch: "develop"), HttpStatusCode.BadRequest);
        await RefuseAsync(Payload(pbiId: 74799), HttpStatusCode.NotFound);
        await RefuseAsync(new { vault = PowerLoomHost.Vault, repo = RepoName }, HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task A_review_run_moves_the_head_of_a_runner_review_but_never_of_a_synced_pull_request()
    {
        await SeedAsync();

        var prId = (await PostAsync(Payload(branch: "feature/74701-moving"))).GetProperty("prId").GetInt32();
        var synced = await SeedSyncedPullRequestAsync();
        var runId = await SeedRunAsync();

        await PostReviewCommentsAsync(runId, "moved-1", prId, Sha('c'));
        await PostReviewCommentsAsync(runId, "moved-2", synced, Sha('d'));

        Assert.Equal(Sha('c'), (await RowAsync(prId)).SourceCommit);
        Assert.Equal("s1", (await RowAsync(synced)).SourceCommit);
    }

    private static string Sha(char digit) => new(digit, 40);

    private static object Payload(string repo = RepoName, string branch = Branch, string branchHead = "b", string baseBranch = "develop", char baseHead = 'a', int? pbiId = Pbi, string taskId = TaskId)
    {
        return new { taskId, vault = PowerLoomHost.Vault, repo, branch, branchHead = Sha(branchHead[0]), @base = baseBranch, baseHead = Sha(baseHead), pbiId };
    }

    private async Task<JsonElement> PostAsync(object payload)
    {
        var request = new RunOutputsRequest(null, null, [new RunOutput("branch-review", JsonSerializer.SerializeToElement(payload, Json))]);
        var response = await host.Host.Scenario(scenario => scenario.Post.Json(request).ToUrl("/api/runs/0/outputs"));

        return response.ReadAsJson<RunOutputsResult>()!.Results[0];
    }

    private Task RefuseAsync(object payload, HttpStatusCode status)
    {
        var request = new RunOutputsRequest(null, null, [new RunOutput("branch-review", JsonSerializer.SerializeToElement(payload, Json))]);

        return host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl("/api/runs/0/outputs");
            scenario.StatusCodeShouldBe(status);
        });
    }

    private async Task PostReviewCommentsAsync(long runId, string stepKey, int prId, string commit)
    {
        var payload = new { prId, commit, localRepoCommit = commit, outdatedIds = Array.Empty<string>(), updates = Array.Empty<object>(), comments = Array.Empty<object>() };
        var request = new RunOutputsRequest(runId, stepKey, [new RunOutput("review-comments", JsonSerializer.SerializeToElement(payload, Json))]);

        await host.Host.Scenario(scenario => scenario.Post.Json(request).ToUrl($"/api/runs/{runId}/outputs"));
    }

    private Task<int> SeedSyncedPullRequestAsync()
    {
        return DbAsync(async db =>
        {
            var id = await db.Database.SqlQueryRaw<int>("select nextval('local_pr_id')::int as \"Value\"").SingleAsync();

            db.PullRequests.Add(new PullRequest { Id = id, Vault = PowerLoomHost.Vault, Origin = PullRequestOrigin.Sync, RepoId = "r-" + RepoName, RepoName = RepoName, Title = "A PR", SourceRef = "refs/heads/synced", TargetRef = "refs/heads/develop", SourceCommit = "s1", WorkItemIds = "[]", Url = "https://x", IsListed = true, Iteration = 1 });
            db.CodeReviews.Add(new CodeReview { PrId = id });
            await db.SaveChangesAsync();

            return id;
        });
    }

    private Task<long> SeedRunAsync()
    {
        return DbAsync(async db =>
        {
            var run = new AgentRun { PbiId = Pbi, Stage = "better-review", Outcome = RunOutcome.Running };

            db.AgentRuns.Add(run);
            await db.SaveChangesAsync();

            return run.Id;
        });
    }

    private Task SeedAsync()
    {
        return DbAsync(async db =>
        {
            if (!await db.Repos.AnyAsync(repo => repo.Name == RepoName))
                db.Repos.Add(new Repo { Id = "r-" + RepoName, AdoProject = "proj", Name = RepoName, RemoteUrl = $"https://dev.azure.com/org/proj/_git/{RepoName}", DefaultBranch = "develop", Vault = PowerLoomHost.Vault });

            if (!await db.WorkItems.AnyAsync(item => item.AdoId == Pbi))
                db.WorkItems.Add(new WorkItem { AdoId = Pbi, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Branch review PBI", AdoState = "Active", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.Development, SyncedAt = DateTime.UtcNow });

            if (!await db.LocalItems.AnyAsync(item => item.Id == TaskId))
                db.LocalItems.Add(new LocalItem { Id = TaskId, Kind = ItemKinds.Review, Vault = PowerLoomHost.Vault, Title = "Review the work branch", Status = ItemStatus.Open, Assignee = "agent:better-review", Data = "{\"repos\":[\"BranchReviewRepo\"]}", HeldBy = "[]" });

            await db.SaveChangesAsync();

            return 0;
        });
    }

    private Task<PullRequest> RowAsync(int id) => DbAsync(db => db.PullRequests.AsNoTracking().Include(row => row.CodeReview).SingleAsync(row => row.Id == id));

    private async Task<T> DbAsync<T>(Func<PowerLoomDbContext, Task<T>> action)
    {
        using var scope = host.Host.Services.CreateScope();

        return await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }
}
