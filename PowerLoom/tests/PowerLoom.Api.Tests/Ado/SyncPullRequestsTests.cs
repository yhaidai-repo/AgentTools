using PowerLoom.Persistence.Runs;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Features.SyncPullRequests;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Contracts;
using PowerLoom.Features.Pbis.BugBatches;
using PowerLoom.Domain.Reviews;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Settings;
using Wolverine;
using Wolverine.Tracking;
using PowerLoom.Api.Tests.Persistence;

namespace PowerLoom.Api.Tests.Ado;

[Collection(PowerLoomCollection.Name)]
public sealed class SyncPullRequestsTests(PowerLoomHost host)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    [Fact]
    public async Task D7_01_Syncing_one_vault_does_not_close_another_vaults_reviews_or_tasks()
    {
        await ConfigureAsync();
        const int mine = 980170;
        const int other = 980171;
        const string otherVault = "review-boundary";
        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
            db.Vaults.Add(new Vault { Name = otherVault, Features = "{}" });
            ReviewFixSeed.Pr(db, mine, PowerLoomHost.Vault);
            ReviewFixSeed.Pr(db, other, otherVault);
            await db.SaveChangesAsync();
            Assert.True((await ReviewQueueing.QueueAsync(db, mine, CancellationToken.None)).Ok);
            Assert.True((await ReviewQueueing.QueueAsync(db, other, CancellationToken.None)).Ok);
        }
        host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client.PullRequests = [];
        await Sync();
        var rows = await LoadAsync();
        Assert.False(rows[mine].IsListed);
        Assert.Equal(ReviewStatus.Closed, rows[mine].CodeReview!.Status);
        Assert.Equal(ItemStatus.Cancelled, Assert.Single(await ReviewTasksAsync(mine)).Status);
        Assert.True(rows[other].IsListed);
        Assert.Equal(ReviewStatus.Active, rows[other].CodeReview!.Status);
        Assert.Equal(ItemStatus.Open, Assert.Single(await ReviewTasksAsync(other)).Status);
    }

    [Fact]
    public async Task Your_pull_requests_get_a_review_and_one_that_leaves_the_list_closes_it()
    {
        await ConfigureAsync();
        var ado = host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;

        ado.PullRequests =
        [
            PullRequest(7101, "POS", "sam@x.io", "c1"),
            PullRequest(7102, "POS", "sam@x.io", "c1", author: "sam@x.io"),
            PullRequest(7103, "POS", "pat@x.io", "c1"),
            PullRequest(7104, "POS", "sam@x.io", "c1", draft: true),
            PullRequest(7105, "POS", "pat@x.io", "c1", author: "sam@x.io"),
        ];
        ado.Details[7101] = new AdoPullRequestDetails(2, [51001]);

        await Sync();
        var mirrored = await LoadAsync();

        Assert.Equal([7101, 7102, 7104, 7105], mirrored.Keys.Where(id => id is >= 7100 and < 7200).Order());
        Assert.Equal((2, "[51001]", ReviewStatus.Active), (mirrored[7101].Iteration, mirrored[7101].WorkItemIds, mirrored[7101].CodeReview!.Status));
        Assert.Null(mirrored[7104].CodeReview);
        Assert.Equal(RunOutcome.Success, await LastRunOutcomeAsync());

        ado.PullRequests = [PullRequest(7104, "POS", "sam@x.io", "c2")];

        await Sync();
        var after = await LoadAsync();

        Assert.Equal((false, ReviewStatus.Closed), (after[7101].IsListed, after[7101].CodeReview!.Status));
        Assert.Contains("completed or abandoned", after[7101].CodeReview!.ClosedReason);
        Assert.Equal(("c2", ReviewStatus.Active), (after[7104].SourceCommit, after[7104].CodeReview!.Status));
    }

    [Fact]
    public async Task A_pull_request_in_a_disabled_repo_gets_no_review_and_its_open_review_closes()
    {
        await ConfigureAsync();
        await AddRepoAsync("r-Legacy", "Legacy");

        var ado = host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;

        ado.PullRequests = [PullRequest(7201, "Legacy", "sam@x.io", "c1")];

        await Sync();
        var before = await LoadAsync();

        Assert.Equal(ReviewStatus.Active, before[7201].CodeReview!.Status);

        await SetExcludedAsync("r-Legacy", true);
        await Sync();
        var after = await LoadAsync();

        Assert.Equal((false, ReviewStatus.Closed), (after[7201].IsListed, after[7201].CodeReview!.Status));
        Assert.Contains("disabled", after[7201].CodeReview!.ClosedReason);
    }

    [Fact]
    public async Task A_newly_listed_pull_request_is_raised_once_with_no_review_task_and_a_draft_waits()
    {
        await ConfigureAsync();

        try
        {
            var ado = host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;

            ado.PullRequests = [PullRequest(7601, "POS", "sam@x.io", "c1"), PullRequest(7602, "POS", "sam@x.io", "c1", draft: true), PullRequest(7603, "POS", "pat@x.io", "c1")];

            var first = await Sync();
            var again = await Sync();

            ado.PullRequests = [PullRequest(7601, "POS", "sam@x.io", "c1"), PullRequest(7602, "POS", "sam@x.io", "c2")];

            var published = await Sync();

            var raised = Assert.Single(first.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Payload.PrId == 7601);
            var assigned = published.Sent.MessagesOf<SyncTriggerRaised>().Where(message => message.Trigger == FlowTriggers.PrAssigned).ToList();

            Assert.Equal((FlowTriggers.PrAssigned, "7601", "PR 7601", "c1"), (raised.Trigger, raised.SubjectKey, raised.Payload.Title, raised.Payload.Commit));
            Assert.DoesNotContain(first.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Payload.PrId is 7602 or 7603);
            Assert.DoesNotContain(again.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Payload.PrId == 7601);
            // The draft was published: it is newly listed now.
            Assert.Equal(["7602"], assigned.Where(message => message.Payload.PrId == 7602).Select(message => message.SubjectKey));
            Assert.Empty(await ReviewTasksAsync(7601));
            Assert.Empty(await ReviewTasksAsync(7602));
        }
        finally
        {
            await SyncTestState.ResetAsync(host);
        }
    }

    // The comments there were before the events existed raise nothing: the first check of a vault counts them as seen, so a Management
    // vault does not burst on the first run after the deploy.
    [Fact]
    public async Task The_first_check_of_a_vault_counts_the_comments_already_there_as_seen_and_only_a_later_one_raises()
    {
        await ConfigureAsync();

        var ado = host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;
        var reviewedAt = DateTime.UtcNow.AddHours(-1);

        ado.PullRequests = [PullRequest(7901, "POS", "sam@x.io", "c1")];
        ado.Threads[7901] = [];

        await Sync();
        await MarkReviewedAsync(7901, reviewedAt);
        await ForgetCommentsSeededAsync();

        // History: comments after the review, never raised in a vault that was handled by Management.
        ado.Threads[7901] = [new AdoThreadComment(1, 1, "lee@x.io", DateTime.UtcNow.AddMinutes(-30)), new AdoThreadComment(2, 2, "pat@x.io", DateTime.UtcNow.AddMinutes(-20))];

        var first = await Sync();

        ado.Threads[7901] = [.. ado.Threads[7901], new AdoThreadComment(2, 3, "lee@x.io", DateTime.UtcNow)];

        var next = await Sync();
        var raised = Assert.Single(next.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.PrNewComment && message.Payload.PrId == 7901);

        Assert.DoesNotContain(first.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.PrNewComment);
        Assert.Equal([2], raised.Payload.Threads);
        Assert.Empty(await ReviewTasksAsync(7901));
    }

    private async Task ForgetCommentsSeededAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await VaultSettings.DeleteAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), PowerLoomHost.Vault, PullRequestSync.CommentsSeededSetting, CancellationToken.None);
    }

    [Fact]
    public async Task A_reviewers_new_comment_is_raised_and_never_queued_and_a_later_comment_in_the_same_thread_is_a_new_event()
    {
        await ConfigureAsync();

        try
        {
            var ado = host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;
            var reviewedAt = DateTime.UtcNow.AddHours(-1);

            ado.PullRequests = [PullRequest(7701, "POS", "sam@x.io", "c1")];
            ado.Threads[7701] = [new AdoThreadComment(1, 1, "lee@x.io", reviewedAt.AddHours(-1))];

            await Sync();
            await MarkReviewedAsync(7701, reviewedAt);

            // The PR author's and your own comments raise nothing; another reviewer's does.
            ado.Threads[7701] = [.. ado.Threads[7701], new AdoThreadComment(2, 1, "sam@x.io", DateTime.UtcNow), new AdoThreadComment(3, 1, "pat@x.io", DateTime.UtcNow)];

            Assert.DoesNotContain((await Sync()).Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.PrNewComment && message.Payload.PrId == 7701);

            ado.Threads[7701] = [.. ado.Threads[7701], new AdoThreadComment(1, 2, "lee@x.io", DateTime.UtcNow)];

            var first = await Sync();
            var again = await Sync();

            ado.Threads[7701] = [.. ado.Threads[7701], new AdoThreadComment(1, 3, "lee@x.io", DateTime.UtcNow)];

            var next = await Sync();

            var comment = Assert.Single(first.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.PrNewComment && message.Payload.PrId == 7701);
            var later = Assert.Single(next.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.PrNewComment && message.Payload.PrId == 7701);

            Assert.Equal([1], comment.Payload.Threads);
            Assert.Equal(7701, comment.Payload.PrId);
            Assert.StartsWith("7701:1:", comment.SubjectKey);
            Assert.NotEqual(comment.SubjectKey, later.SubjectKey);
            Assert.DoesNotContain(again.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.PrNewComment && message.Payload.PrId == 7701);
            // Nothing is queued in the pool, in any case: the flows that listen decide what runs (user decision 2026-11-11).
            Assert.Empty(await ReviewTasksAsync(7701));
        }
        finally
        {
            await SyncTestState.ResetAsync(host);
        }
    }

    // One event per PR and check, whatever the number of comments (user decision 2026-11-14): a flow gets one task per PR per sync.
    [Fact]
    public async Task All_the_reviewers_new_comments_of_a_PR_in_one_sync_are_one_event_that_lists_them_and_none_comes_twice()
    {
        await ConfigureAsync();

        try
        {
            var ado = host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;
            var reviewedAt = DateTime.UtcNow.AddHours(-1);

            ado.PullRequests = [PullRequest(7711, "POS", "sam@x.io", "c1")];
            ado.Threads[7711] = [];

            await Sync();
            await MarkReviewedAsync(7711, reviewedAt);

            ado.Threads[7711] =
            [
                new AdoThreadComment(1, 1, "lee@x.io", DateTime.UtcNow, "Missing a null check", "/src/Orders.cs", 12),
                new AdoThreadComment(2, 1, "kim@x.io", DateTime.UtcNow, "Name this better", "/src/Names.cs", 3),
                new AdoThreadComment(2, 2, "lee@x.io", DateTime.UtcNow, "Agreed, rename it"),
                new AdoThreadComment(3, 1, "kim@x.io", DateTime.UtcNow, "Is the PR description up to date?"),
            ];

            var first = await Sync();
            var again = await Sync();

            var batch = Assert.Single(first.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.PrNewComment && message.Payload.PrId == 7711);

            Assert.Equal([1, 2, 3], batch.Payload.Threads);
            Assert.Equal(
                [(1, 1, "lee@x.io", "/src/Orders.cs", (int?)12, "Missing a null check"), (2, 1, "kim@x.io", "/src/Names.cs", 3, "Name this better"), (2, 2, "lee@x.io", null, null, "Agreed, rename it"), (3, 1, "kim@x.io", null, null, "Is the PR description up to date?")],
                batch.Payload.Comments!.Select(comment => (comment.ThreadId, comment.CommentId, comment.Author, comment.File, comment.Line, comment.Text)));
            Assert.DoesNotContain(again.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.PrNewComment && message.Payload.PrId == 7711);

            // A later comment is a batch of its own that never repeats the earlier ones.
            ado.Threads[7711] = [.. ado.Threads[7711], new AdoThreadComment(1, 2, "lee@x.io", DateTime.UtcNow, "One more")];

            var next = await Sync();
            var later = Assert.Single(next.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.PrNewComment && message.Payload.PrId == 7711);

            Assert.Equal(["One more"], later.Payload.Comments!.Select(comment => comment.Text));
            Assert.NotEqual(batch.SubjectKey, later.SubjectKey);
            Assert.Empty(await ReviewTasksAsync(7711));
        }
        finally
        {
            await SyncTestState.ResetAsync(host);
        }
    }

    // A comment is remembered as seen only after its event went out: a failed bug lookup leaves it new for the next check.
    [Fact]
    public async Task A_failure_while_raising_a_reviewers_comment_leaves_it_new_for_the_next_check()
    {
        await ConfigureAsync();
        await SeedParentAsync(7720);

        var ado = host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;

        try
        {
            ado.WorkItems = [WorkItemMapperTests.Item(7722, 1, """{"System.WorkItemType":"Task","System.Title":"[BUG] Found in review","System.Parent":7720,"System.State":"New","System.Description":"<p>steps</p>"}""")];
            ado.PullRequests = [PullRequest(7721, "POS", "sam@x.io", "c1")];
            ado.Threads[7721] = [];

            await Sync();
            await MarkReviewedAsync(7721, DateTime.UtcNow.AddHours(-1));

            ado.Threads[7721] = [new AdoThreadComment(1, 1, "lee@x.io", DateTime.UtcNow, "Same finding as #7722"), new AdoThreadComment(2, 1, "lee@x.io", DateTime.UtcNow, "Rename this variable")];
            ado.FailFullWorkItemReads = true;

            await Assert.ThrowsAnyAsync<Exception>(Sync);

            Assert.DoesNotContain("2:1", await SeenCommentsAsync(7721));

            ado.FailFullWorkItemReads = false;

            var again = await Sync();
            var raised = Assert.Single(again.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.PrNewComment && message.Payload.PrId == 7721);

            Assert.Contains("2:1", await SeenCommentsAsync(7721));
            Assert.Equal([2], raised.Payload.Threads);
        }
        finally
        {
            ado.FailFullWorkItemReads = false;
            await SyncTestState.ResetAsync(host);
            await SyncTestState.ForgetPbisAsync(host, 7720, 7722);
        }
    }

    private async Task<List<string>> SeenCommentsAsync(int prId)
    {
        using var scope = host.Host.Services.CreateScope();
        var seen = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().CodeReviews.AsNoTracking().Where(review => review.PrId == prId).Select(review => review.SeenComments).SingleAsync();

        return seen is null ? [] : JsonSerializer.Deserialize<List<string>>(seen)!;
    }

    // QA writes a comment and a Bug for one finding (user decision 2026-11-09): the comment is the bug's.
    [Fact]
    public async Task A_reviewers_comment_that_references_a_bug_raises_no_event_while_the_other_comments_do()
    {
        await ConfigureAsync();
        await SeedBugAsync(7810, 7811);

        try
        {
            var ado = host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;
            var reviewedAt = DateTime.UtcNow.AddHours(-1);

            ado.PullRequests = [PullRequest(7801, "POS", "sam@x.io", "c1"), PullRequest(7802, "POS", "sam@x.io", "c1")];
            ado.Threads[7801] = [];
            ado.Threads[7802] = [];

            await Sync();
            await MarkReviewedAsync(7801, reviewedAt);
            await MarkReviewedAsync(7802, reviewedAt);

            ado.Threads[7801] = [new AdoThreadComment(1, 1, "lee@x.io", DateTime.UtcNow, "See bug #7811, it breaks")];
            ado.Threads[7802] = [new AdoThreadComment(1, 1, "lee@x.io", DateTime.UtcNow, "See https://dev.azure.com/org/proj/_workitems/edit/7811"), new AdoThreadComment(2, 1, "lee@x.io", DateTime.UtcNow, "Rename this, see #7811 is unrelated to #1")];

            var first = await Sync();

            // Thread 2 mentions the bug too, so it is the bug's as well: nothing is raised for either PR.
            Assert.DoesNotContain(first.Sent.MessagesOf<SyncTriggerRaised>(), raised => raised.Trigger == FlowTriggers.PrNewComment && raised.Payload.PrId is 7801 or 7802);

            ado.Threads[7802] = [.. ado.Threads[7802], new AdoThreadComment(3, 1, "lee@x.io", DateTime.UtcNow, "Rename this variable")];

            var next = await Sync();
            var raised = Assert.Single(next.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.PrNewComment && message.Payload.PrId is 7801 or 7802);

            Assert.Equal(7802, raised.Payload.PrId);
            Assert.Equal([3], raised.Payload.Threads);
            Assert.Empty(await ReviewTasksAsync(7801));
            Assert.Empty(await ReviewTasksAsync(7802));
        }
        finally
        {
            await SyncTestState.ForgetPbisAsync(host, 7810, 7811);
        }
    }

    [Fact]
    public async Task A_comment_on_a_bug_fetched_from_ADO_joins_the_next_bug_event_so_the_finding_triggers_once()
    {
        await ConfigureAsync();
        await SeedParentAsync(7820);

        try
        {
            var ado = host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;
            var reviewedAt = DateTime.UtcNow.AddHours(-1);

            ado.WorkItems =
            [
                WorkItemMapperTests.Item(7821, 1, """{"System.WorkItemType":"Task","System.Title":"[BUG] Found in review","System.Parent":7820,"System.State":"New","System.Description":"<p>steps</p>"}"""),
                WorkItemMapperTests.Item(7822, 1, """{"System.WorkItemType":"Task","System.Title":"Plain task","System.Parent":7820,"System.State":"New"}"""),
            ];
            ado.PullRequests = [PullRequest(7803, "POS", "sam@x.io", "c1")];
            ado.Threads[7803] = [];

            await Sync();
            await MarkReviewedAsync(7803, reviewedAt);

            ado.Threads[7803] =
            [
                new AdoThreadComment(1, 1, "lee@x.io", DateTime.UtcNow, "Same finding as #7821"),
                new AdoThreadComment(2, 1, "lee@x.io", DateTime.UtcNow, "Do it in #7822 instead"),
            ];

            var session = await Sync();
            var comment = Assert.Single(session.Sent.MessagesOf<SyncTriggerRaised>(), raised => raised.Trigger == FlowTriggers.PrNewComment);
            var batches = await StartBugBatchesAsync();
            var again = await StartBugBatchesAsync();

            // The bug was fetched by the single work-item sync; the Task referenced stays an ordinary comment.
            Assert.Equal([2], comment.Payload.Threads);
            Assert.True(await BugExistsAsync(7821));
            Assert.False(await BugExistsAsync(7822));
            Assert.Equal([7821], Assert.Single(batches.Sent.MessagesOf<SyncTriggerRaised>(), raised => raised.Trigger == FlowTriggers.NewBug).Payload.Bugs!.Select(bug => bug.AdoId));
            Assert.DoesNotContain(again.Sent.MessagesOf<SyncTriggerRaised>(), raised => raised.Trigger == FlowTriggers.NewBug);
        }
        finally
        {
            await SyncTestState.ResetAsync(host);
            await SyncTestState.ForgetPbisAsync(host, 7820, 7821, 7822);
        }
    }

    [Fact]
    public void Only_a_work_item_reference_counts_not_a_PR_number_a_bang_or_a_longer_token()
    {
        Assert.Equal([34, 78, 9], BugReferences.IdsIn("PR #12 is fine, see #34 and !56 and #12ab34, colour #fff, _workitems/edit/78 and (#9)"));
        Assert.Empty(BugReferences.IdsIn("pull request #5 and id#7 and !8 and PR#9"));
    }

    [Fact]
    public async Task A_comment_on_a_bug_of_a_PBI_PowerLoom_does_not_have_stays_a_comment_and_the_bug_is_not_stored()
    {
        await ConfigureAsync();

        try
        {
            var ado = host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;

            ado.WorkItems = [WorkItemMapperTests.Item(7831, 1, """{"System.WorkItemType":"Task","System.Title":"[BUG] Elsewhere","System.Parent":7830,"System.State":"New"}""")];
            ado.PullRequests = [PullRequest(7804, "POS", "sam@x.io", "c1")];
            ado.Threads[7804] = [];

            await Sync();
            await MarkReviewedAsync(7804, DateTime.UtcNow.AddHours(-1));

            ado.Threads[7804] = [new AdoThreadComment(1, 1, "lee@x.io", DateTime.UtcNow, "This is bug #7831")];

            var session = await Sync();

            // The bug's parent is not in the vault, so nothing is stored (not as a bug, not as a top-level PBI) and the comment counts.
            Assert.Single(session.Sent.MessagesOf<SyncTriggerRaised>(), raised => raised.Trigger == FlowTriggers.PrNewComment);
            Assert.False(await BugExistsAsync(7831));
            Assert.False(await WorkItemExistsAsync(7831));
        }
        finally
        {
            await SyncTestState.ResetAsync(host);
        }
    }

    private async Task<bool> WorkItemExistsAsync(int id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AnyAsync(item => item.AdoId == id);
    }

    private Task<ITrackedSession> StartBugBatchesAsync()
    {
        return host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync((Func<IMessageContext, Task>)(async _ =>
        {
            using var scope = host.Host.Services.CreateScope();

            await scope.ServiceProvider.GetRequiredService<BugBatchStarter>().StartAsync(7820, CancellationToken.None);
        }));
    }

    private async Task<bool> BugExistsAsync(int id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Bugs.AnyAsync(bug => bug.WorkItemId == id);
    }

    private async Task SeedParentAsync(int id)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.WorkItems.Add(new WorkItem { AdoId = id, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = $"Parent {id}", AdoState = "Committed", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.Development, SyncedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
    }

    private async Task SeedBugAsync(int parent, int bug)
    {
        await SeedParentAsync(parent);

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.WorkItems.Add(new WorkItem { AdoId = bug, Vault = PowerLoomHost.Vault, ParentId = parent, Type = "Task", Title = "[BUG] seeded", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.Development, SyncedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        db.Bugs.Add(new Bug { WorkItemId = bug, PbiId = parent, ReportedBy = "sync", FoundIn = PipelineStatus.Development, Source = BugSource.Ado });
        await db.SaveChangesAsync();
    }

    private static AdoPullRequest PullRequest(int id, string repo, string reviewer, string commit, string author = "pat@x.io", bool draft = false)
    {
        return new AdoPullRequest(id, $"r-{repo}", repo, $"PR {id}", null, draft, author, "refs/heads/f", "refs/heads/main", commit, "t1", [reviewer], "2026-10-01T10:00:00Z", $"https://x/pr/{id}");
    }

    private Task<ITrackedSession> Sync() => host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(bus => bus.PublishAsync(new SyncPullRequests(PowerLoomHost.Vault)).AsTask());

    private async Task ConfigureAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var store = scope.ServiceProvider.GetRequiredService<AdoSettingsStore>();

        await store.SaveAdoAsync(PowerLoomHost.Vault, new AdoSettings { Enabled = true, OrgUrl = "https://dev.azure.com/org", Project = "proj", Team = "Team", User = "sam@x.io", Pat = "token" }, CancellationToken.None);
    }

    private async Task<Dictionary<int, PullRequest>> LoadAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().PullRequests.AsNoTracking().Include(pr => pr.CodeReview).ToDictionaryAsync(pr => pr.Id);
    }

    private async Task<RunOutcome> LastRunOutcomeAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().AgentRuns.AsNoTracking().Where(run => run.Stage == JobStages.PullRequests).OrderByDescending(run => run.Id).Select(run => run.Outcome).FirstAsync();
    }

    private async Task MarkReviewedAsync(int prId, DateTime reviewedAt)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().CodeReviews.Where(review => review.PrId == prId).ExecuteUpdateAsync(set => set.SetProperty(review => review.ReviewedAt, reviewedAt).SetProperty(review => review.ReviewedCommit, "c1"));
    }

    private async Task<List<LocalItem>> ReviewTasksAsync(int prId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await ReviewTasks.Of(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), prId).AsNoTracking().ToListAsync();
    }

    private async Task AddRepoAsync(string id, string name)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.Repos.Add(new Repo { Id = id, AdoProject = "Proj", Name = name, RemoteUrl = "https://x", Vault = PowerLoomHost.Vault });

        await db.SaveChangesAsync();
    }

    private async Task SetExcludedAsync(string id, bool excluded)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Repos.Where(repo => repo.Id == id).ExecuteUpdateAsync(set => set.SetProperty(repo => repo.Excluded, excluded));
    }
}
