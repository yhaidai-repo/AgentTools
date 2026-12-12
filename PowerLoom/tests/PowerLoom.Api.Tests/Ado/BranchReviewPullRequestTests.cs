using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Features.AddReview.Models;
using PowerLoom.AdoIntegration.Features.SyncPullRequests;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using PowerLoom.Persistence.Reviews;
using System.Text.Json;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Ado;

// A branch review follows the PR made from its branch (fix plan P03, decisions D14 and D15): a completed or abandoned PR closes
// it, an active one takes it over with its comments, versions, links, bugs and review tasks.
[Collection(PowerLoomCollection.Name)]
public sealed class BranchReviewPullRequestTests(PowerLoomHost host)
{
    private const string RepoId = "r-PVSInternal";
    private const string RepoName = "PVS.Internal";
    private const int Pbi = 39262;
    private const int BugId = 39263;
    private const int RefusedWorkItem = 39264;
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    // The reported case (2026-12-07): PR 6662 completed into regression-fixes while the branch is still in Azure DevOps.
    [Fact]
    public async Task A_completed_PR_from_the_branch_closes_the_branch_review_though_the_branch_is_still_there()
    {
        var branch = "improvement/39262-verification-lookup-fixes";
        var id = await AddBranchReviewAsync(branch);

        Ado().PullRequests = [Pr(6662, branch, "completed", ClosedLater())];
        await Sync();

        var row = await RowAsync(id);

        Assert.Equal((false, ReviewStatus.Closed), (row!.IsListed, row.CodeReview!.Status));
        Assert.Equal("PR !6662 completed in Azure DevOps", row.CodeReview.ClosedReason);
    }

    [Fact]
    public async Task An_abandoned_PR_from_the_branch_closes_the_branch_review()
    {
        var branch = "improvement/39262-abandoned";
        var id = await AddBranchReviewAsync(branch);

        Ado().PullRequests = [Pr(6663, branch, "abandoned", ClosedLater())];
        await Sync();

        var row = await RowAsync(id);

        Assert.Equal((false, ReviewStatus.Closed), (row!.IsListed, row.CodeReview!.Status));
        Assert.Equal("PR !6663 abandoned in Azure DevOps", row.CodeReview.ClosedReason);
    }

    // A PR that closed before the branch review was added says nothing about it (reviewer decision 2026-12-10).
    [Fact]
    public async Task A_branch_review_added_after_an_old_completed_PR_stays_listed_and_follows_its_branch()
    {
        var branch = "improvement/39262-reused";
        var id = await AddBranchReviewAsync(branch);

        Ado().PullRequests = [Pr(6667, branch, "completed", DateTime.UtcNow.AddDays(-30))];
        await Sync();

        var row = await RowAsync(id);

        Assert.Equal((true, ReviewStatus.Active, "h1"), (row!.IsListed, row.CodeReview!.Status, row.SourceCommit));
    }

    // D14 within one sync: the PR is yours, so the sync lists it; the take-over still brings the branch's whole review into it.
    [Fact]
    public async Task An_active_PR_listed_as_yours_in_the_same_sync_gets_the_branch_reviews_summary_and_comments()
    {
        var branch = "improvement/39262-mine";
        var id = await AddBranchReviewAsync(branch);
        var task = await SeedReviewHistoryAsync(id, ItemStatus.Done);

        Ado().PullRequests = [Pr(6668, branch, "active") with { Reviewers = ["sam@x.io"] }];
        await Sync();

        var old = await RowAsync(id);
        var pr = await RowAsync(6668);
        var moved = await MovedAsync(task);

        Assert.Null(old);
        Assert.Equal((true, ReviewStatus.Active, "Branch summary", true), (pr!.IsListed, pr.CodeReview!.Status, pr.CodeReview.SummaryMd, pr.CodeReview.ReviewedAt is not null));
        Assert.Equal($"RC-{id}-1", Assert.Single(moved.Comments));
        Assert.Equal((1, 6668), (moved.Versions, moved.TaskPrId));
    }

    [Fact]
    public async Task An_active_PR_from_the_branch_takes_the_review_over_and_the_branch_row_goes()
    {
        var branch = "improvement/39262-active";
        var id = await AddBranchReviewAsync(branch);
        var task = await SeedReviewHistoryAsync(id, ItemStatus.Done);

        Ado().PullRequests = [Pr(6661, branch, "completed"), Pr(6662, branch, "active")];
        await Sync();

        var old = await RowAsync(id);
        var pr = await RowAsync(6662);
        var moved = await MovedAsync(task);

        Assert.Null(old);
        Assert.Equal((PullRequestOrigin.User, true, ReviewStatus.Active, "Branch summary"), (pr!.Origin, pr.IsListed, pr.CodeReview!.Status, pr.CodeReview.SummaryMd));
        Assert.Equal($"RC-{id}-1", Assert.Single(moved.Comments));
        Assert.Equal((1, 6662, 6662), (moved.Versions, moved.TaskPrId, moved.BugPrId));
        Assert.Equal((1, 1), (moved.CommentLinks, moved.RefusedLinks));
    }

    // D14: the PR's own review stays; the branch's comments, versions and links join it, and a link both have stays once.
    [Fact]
    public async Task An_active_PR_that_already_has_a_review_keeps_it_and_gets_the_branch_reviews_comments()
    {
        var branch = "improvement/39262-reviewed";
        var id = await AddBranchReviewAsync(branch);
        var task = await SeedReviewHistoryAsync(id, ItemStatus.Done);

        await SeedReviewedPullRequestAsync(6664, branch);
        Ado().PullRequests = [Pr(6664, branch, "active")];
        await Sync();

        var old = await RowAsync(id);
        var pr = await RowAsync(6664);
        var moved = await MovedAsync(task);
        var branchReviewLeft = await CountAsync(db => db.CodeReviews.CountAsync(review => review.PrId == id));

        Assert.Null(old);
        Assert.Equal(0, branchReviewLeft);
        Assert.Equal(("PR summary", ReviewStatus.Active), (pr!.CodeReview!.SummaryMd, pr.CodeReview.Status));
        Assert.Equal($"RC-{id}-1", Assert.Single(moved.Comments));
        Assert.Equal((2, 6664, 6664), (moved.Versions, moved.TaskPrId, moved.BugPrId));
        Assert.Equal((1, 1), (moved.CommentLinks, moved.RefusedLinks));
    }

    [Fact]
    public async Task An_unreachable_Azure_DevOps_changes_nothing()
    {
        var branch = "improvement/39262-offline";
        var id = await AddBranchReviewAsync(branch);
        var ado = Ado();

        await SeedReviewHistoryAsync(id, ItemStatus.Done);
        ado.PullRequests = [Pr(6665, branch, "active")];
        ado.BranchPullRequestsOutage = new AdoRequestException(0, "synthetic outage");

        try
        {
            await Sync();
        }
        finally
        {
            ado.BranchPullRequestsOutage = null;
        }

        var row = await RowAsync(id);
        var pr = await RowAsync(6665);
        var comments = await CountAsync(db => db.ReviewComments.CountAsync(comment => comment.PrId == id));

        Assert.Equal((true, ReviewStatus.Active, PullRequestOrigin.Local), (row!.IsListed, row.CodeReview!.Status, row.Origin));
        Assert.Null(pr);
        Assert.Equal(1, comments);
    }

    [Fact]
    public async Task A_review_run_still_writing_to_the_branch_review_holds_the_take_over_for_a_later_sync()
    {
        var branch = "improvement/39262-running";
        var id = await AddBranchReviewAsync(branch);
        var task = await SeedReviewHistoryAsync(id, ItemStatus.InProgress);

        Ado().PullRequests = [Pr(6666, branch, "active")];
        await Sync();

        var row = await RowAsync(id);
        var pr = await RowAsync(6666);

        await FinishTaskAsync(task);

        Assert.Equal((true, ReviewStatus.Active), (row!.IsListed, row.CodeReview!.Status));
        Assert.Null(pr);
    }

    private async Task<int> AddBranchReviewAsync(string branch)
    {
        await SeedAsync();

        var ado = Ado();

        ado.PullRequests = [];
        ado.BranchHeads[$"{RepoId}:{branch}"] = "h1";

        var added = await host.Host.PostJson(new AddReviewRequest(PowerLoomHost.Vault, RepoName, branch, null, null), "/api/reviews").Receive<AddedReview>();

        Assert.Equal("branch", added!.Kind);

        return added.PrId;
    }

    // What a branch review collects: a comment, a version, a review task, a bug found on it and work item links.
    private async Task<string> SeedReviewHistoryAsync(int id, ItemStatus taskStatus)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var task = $"CR-{id}-1";

        db.ReviewComments.Add(new ReviewComment { Id = $"RC-{id}-1", PrId = id, Commit = "h1", FilePath = "a.cs", StartLine = 1, EndLine = 2, BodyMd = "Check this.", CodeSnippet = "x", SnippetStartLine = 1, Severity = ReviewSeverity.Minor, Status = ReviewCommentStatus.Open });
        db.CodeReviewVersions.Add(new CodeReviewVersion { PrId = id, ReviewedCommit = "h1", SummaryMd = "Branch summary" });
        db.LocalItems.Add(new LocalItem { Id = task, Kind = ItemKinds.Review, Title = $"Review PR {id}", Status = taskStatus, Assignee = "agent:*", Data = JsonSerializer.Serialize(new { prId = id, commit = "h1" }), Vault = PowerLoomHost.Vault, HeldBy = "[]" });
        db.PrCommentWorkItems.Add(new PrCommentWorkItem { PrId = id, ThreadId = 1, CommentId = 1, WorkItemId = BugId, PbiId = Pbi });
        db.PrRefusedWorkItems.Add(new PrRefusedWorkItem { PrId = id, WorkItemId = RefusedWorkItem, IsAnyMention = true });
        await db.SaveChangesAsync();

        await db.CodeReviews.Where(review => review.PrId == id).ExecuteUpdateAsync(set => set.SetProperty(review => review.SummaryMd, "Branch summary").SetProperty(review => review.ReviewedAt, DateTime.UtcNow));
        await db.Bugs.Where(bug => bug.WorkItemId == BugId).ExecuteUpdateAsync(set => set.SetProperty(bug => bug.PrId, (int?)id));

        return task;
    }

    // The user added the PR to Reviews before: its own review, a version, and the same work item links the branch review has.
    private async Task SeedReviewedPullRequestAsync(int prId, string branch)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var row = new PullRequest { Id = prId, Vault = PowerLoomHost.Vault, Origin = PullRequestOrigin.User };

        PullRequestMirror.Mirror(row, Pr(prId, branch, "active"), new AdoPullRequestDetails(1, []));
        db.PullRequests.Add(row);
        db.CodeReviews.Add(new CodeReview { PrId = prId, SummaryMd = "PR summary" });
        db.CodeReviewVersions.Add(new CodeReviewVersion { PrId = prId, ReviewedCommit = "c1", SummaryMd = "PR summary" });
        db.PrCommentWorkItems.Add(new PrCommentWorkItem { PrId = prId, ThreadId = 1, CommentId = 1, WorkItemId = BugId, PbiId = Pbi });
        db.PrRefusedWorkItems.Add(new PrRefusedWorkItem { PrId = prId, WorkItemId = RefusedWorkItem, IsAnyMention = true });
        await db.SaveChangesAsync();
    }

    // Where the branch review's history is after the sync, read by the ids it had.
    private async Task<(List<string> Comments, int Versions, int TaskPrId, int BugPrId, int CommentLinks, int RefusedLinks)> MovedAsync(string task)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var data = await db.LocalItems.Where(item => item.Id == task).Select(item => item.Data).SingleAsync();
        var prId = JsonDocument.Parse(data!).RootElement.GetProperty("prId").GetInt32();
        var comments = await db.ReviewComments.Where(comment => comment.PrId == prId).Select(comment => comment.Id).ToListAsync();
        var versions = await db.CodeReviewVersions.CountAsync(version => version.PrId == prId);
        var bugPrId = await db.Bugs.Where(bug => bug.WorkItemId == BugId).Select(bug => bug.PrId).SingleAsync();
        var commentLinks = await db.PrCommentWorkItems.CountAsync(link => link.PrId == prId);
        var refusedLinks = await db.PrRefusedWorkItems.CountAsync(link => link.PrId == prId);

        return (comments, versions, prId, bugPrId ?? 0, commentLinks, refusedLinks);
    }

    // No run works on the seeded task: it is finished so it holds no other test's dispatch.
    private async Task FinishTaskAsync(string task)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.LocalItems.Where(item => item.Id == task).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Done));
    }

    private async Task<int> CountAsync(Func<PowerLoomDbContext, Task<int>> count)
    {
        using var scope = host.Host.Services.CreateScope();

        return await count(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }

    private FakeAdoClient Ado() => host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;

    private static AdoPullRequest Pr(int id, string branch, string status, DateTime? closedDate = null)
    {
        return new AdoPullRequest(id, RepoId, RepoName, $"PR {id}", null, false, "pat@x.io", $"refs/heads/{branch}", "refs/heads/regression-fixes", "c1", "t1", [], "2026-12-01T10:00:00Z", $"https://x/pr/{id}", status, closedDate);
    }

    // After the branch review was added, with room for a database clock that runs ahead of the test's.
    private static DateTime ClosedLater() => DateTime.UtcNow.AddMinutes(5);

    private Task<ITrackedSession> Sync() => host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(bus => bus.PublishAsync(new SyncPullRequests(PowerLoomHost.Vault)).AsTask());

    private async Task<PullRequest?> RowAsync(int id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().PullRequests.AsNoTracking().Include(row => row.CodeReview).SingleOrDefaultAsync(row => row.Id == id);
    }

    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await scope.ServiceProvider.GetRequiredService<AdoSettingsStore>().SaveAdoAsync(PowerLoomHost.Vault, new AdoSettings { Enabled = true, OrgUrl = "https://dev.azure.com/org", Project = "proj", Team = "Team", User = "sam@x.io", Pat = "token" }, CancellationToken.None);

        if (!await db.Repos.AnyAsync(repo => repo.Id == RepoId))
        {
            db.Repos.Add(new Repo { Id = RepoId, AdoProject = "proj", Name = RepoName, RemoteUrl = $"https://org@dev.azure.com/org/proj/_git/{RepoName}", DefaultBranch = "refs/heads/regression-fixes", Vault = PowerLoomHost.Vault });
        }

        if (!await db.WorkItems.AnyAsync(item => item.AdoId == Pbi))
        {
            db.WorkItems.Add(WorkItemOf(Pbi, "Product Backlog Item", null));
            db.WorkItems.Add(WorkItemOf(BugId, "Bug", Pbi));
            db.Bugs.Add(new Bug { WorkItemId = BugId, PbiId = Pbi, ReportedBy = "sync", FoundIn = PipelineStatus.Development, Source = BugSource.Ado });
        }

        await db.SaveChangesAsync();
    }

    private static WorkItem WorkItemOf(int id, string type, int? parent)
    {
        return new WorkItem { AdoId = id, Vault = PowerLoomHost.Vault, Type = type, Title = $"{type} {id}", AdoState = "Active", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.Development, ParentId = parent, SyncedAt = DateTime.UtcNow };
    }
}
