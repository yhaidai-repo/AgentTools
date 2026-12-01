using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Flows;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Reviews.FixTask;
using PowerLoom.Features.Reviews.FixTask.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Reviews;

// The review's one fix task (user decision 2026-11-14), made by the user only: a `fix` task on the PR's PBI whose note names the PR's source
// branch and lists the open comments; comments an open fix task has are left out, and calls at the same time make one task.
[Collection(PowerLoomCollection.Name)]
public sealed class ReviewFixTaskTests(PowerLoomHost host) : IAsyncLifetime
{
    private const int Pbi = 73001;
    private const int Pr = 73002;

    public async Task InitializeAsync()
    {
        await OrchestratedTestExecution.SeedAgentsAsync(host);
        await OrchestratedTestExecution.SeedFixAgentAsync(host);
    }

    public Task DisposeAsync() => OrchestratedTestExecution.CleanUpAsync(host);

    [Fact]
    public async Task The_fix_task_lists_the_open_and_answered_comments_on_the_PRs_source_branch_and_leaves_withdrawn_fixed_and_outdated_ones_out()
    {
        await SeedReviewAsync(Pr, [Pbi]);

        var made = await CreateAsync(Pr);
        var task = await LoadAsync(made.TaskId);
        var body = task.Body!.Replace("\r\n", "\n");

        Assert.Equal((Pbi, "feature/archive", 0), (made.PbiId, made.Branch, made.Skipped.Count));
        Assert.Equal([$"RC-{Pr}-001", $"RC-{Pr}-002"], made.Comments);
        Assert.Equal((ItemKinds.Fix, Pbi, ItemStatus.Open, "agent:*"), (task.Kind, task.PbiId, task.Status, task.Assignee));
        Assert.Equal("Fix 2 review comments of PR 73002: Archive expired orders", task.Title);
        Assert.Contains("Branch: feature/archive (the PR's source branch; its target is main).", body);
        Assert.Contains($"Comments (2): RC-{Pr}-001, RC-{Pr}-002", body);
        Assert.DoesNotContain("Issue:", body);
        Assert.DoesNotContain("filter in SQL", body);
        Assert.DoesNotContain($"RC-{Pr}-003", body);
        Assert.DoesNotContain($"RC-{Pr}-004", body);
        Assert.DoesNotContain($"RC-{Pr}-005", body);
        Assert.Equal([$"RC-{Pr}-001", $"RC-{Pr}-002"], ReviewFixNote.IdsIn(task.Body));
    }

    [Fact]
    public async Task Comments_an_open_fix_task_has_are_left_out_nothing_is_made_when_none_is_left_and_a_finished_task_holds_nothing()
    {
        await SeedReviewAsync(Pr + 10, [Pbi]);

        var first = await CreateAsync(Pr + 10);

        await AddCommentAsync(Pr + 10, 6, ReviewCommentStatus.Open, "A new point.");

        var second = await CreateAsync(Pr + 10);

        Assert.Equal([$"RC-{Pr + 10}-006"], second.Comments);
        Assert.Equal([$"RC-{Pr + 10}-001", $"RC-{Pr + 10}-002"], second.Skipped.Select(skipped => skipped.Id));
        Assert.All(second.Skipped, skipped => Assert.Equal(first.TaskId, skipped.TaskId));

        var refused = await TryCreateAsync(Pr + 10);

        Assert.Contains($"Every open comment of pull request {Pr + 10} is in an open fix task already ({first.TaskId}, {second.TaskId}).", refused.Problem!.Detail);

        await SetStatusAsync(first.TaskId, ItemStatus.Done);

        var again = await CreateAsync(Pr + 10);

        Assert.Equal([$"RC-{Pr + 10}-001", $"RC-{Pr + 10}-002"], again.Comments);
    }

    [Fact]
    public async Task Calls_at_the_same_time_make_one_task_and_the_others_find_it()
    {
        await SeedReviewAsync(Pr + 20, [Pbi]);

        var results = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => TryCreateAsync(Pr + 20)));
        var tasks = await FixTasksOfAsync(Pr + 20);

        Assert.Single(tasks);
        Assert.Equal(1, results.Count(result => result.Ok));
        Assert.All(results.Where(result => !result.Ok), result => Assert.Contains("is in an open fix task already", result.Problem!.Detail));
    }

    [Fact]
    public async Task The_PBI_is_the_one_among_the_linked_items_and_a_bug_only_when_no_PBI_is_linked()
    {
        await SeedWorkItemAsync(Pbi + 1, "Task");
        await SeedWorkItemAsync(Pbi + 2, "Bug");
        await SeedReviewAsync(Pr + 30, [Pbi + 1, Pbi + 2, Pbi]);

        Assert.Equal(Pbi, (await CreateAsync(Pr + 30)).PbiId);

        await SeedReviewAsync(Pr + 31, [Pbi + 1, Pbi + 2]);

        Assert.Equal(Pbi + 2, (await CreateAsync(Pr + 31)).PbiId);
    }

    // A task takes the comments that fit its budget (each issue and answer counted up to TextCap characters, 3,000 + 3,000 + 200 here, so nine fit
    // in 60,000); the rest stay open with no task, the result names them, and the next call takes them.
    [Fact]
    public async Task A_task_takes_the_comments_that_fit_its_budget_and_the_rest_stay_open_for_the_next_task()
    {
        await SeedReviewAsync(Pr + 40, [Pbi], comments: false);
        await AddManyCommentsAsync(Pr + 40, 30, 4_000);

        var first = await CreateAsync(Pr + 40);
        var second = await CreateAsync(Pr + 40);
        var note = (await LoadAsync(first.TaskId)).Body!;

        Assert.Equal(Enumerable.Range(1, 9).Select(number => $"RC-{Pr + 40}-{number:000}"), first.Comments);
        Assert.Equal(Enumerable.Range(10, 21).Select(number => $"RC-{Pr + 40}-{number:000}"), first.LeftOut);
        Assert.Equal(Enumerable.Range(10, 9).Select(number => $"RC-{Pr + 40}-{number:000}"), second.Comments);
        Assert.Equal(12, second.LeftOut.Count);
        Assert.Empty(first.Skipped);
        Assert.Equal(first.Comments, ReviewFixNote.IdsIn(note));
        Assert.DoesNotContain($"RC-{Pr + 40}-010", note);
        Assert.InRange(note.Length, 1, 3_000);
    }

    // The comments are listed once, in the run's block: the note carries their ids, never their text, so it is short however long they are.
    [Fact]
    public async Task The_note_carries_the_ids_and_not_the_text_of_the_comments_even_for_the_most_a_task_takes()
    {
        await SeedReviewAsync(Pr + 45, [Pbi], comments: false);
        await AddManyCommentsAsync(Pr + 45, 400, 10);

        var made = await CreateAsync(Pr + 45);
        var note = (await LoadAsync(made.TaskId)).Body!;

        Assert.Equal((272, 128), (made.Comments.Count, made.LeftOut.Count));
        Assert.Equal(made.Comments, ReviewFixNote.IdsIn(note));
        Assert.DoesNotContain("xxxxxxxxxx", note);
        Assert.InRange(note.Length, 1, 10_000);
    }

    [Fact]
    public async Task A_review_of_another_vault_a_PR_without_a_PBI_and_one_without_open_comments_are_refused_with_the_reason_and_make_no_task()
    {
        await SeedReviewAsync(Pr + 50, []);
        await SeedReviewAsync(Pr + 51, [Pbi], comments: false);

        var noPbi = await TryCreateAsync(Pr + 50);
        var nothing = await TryCreateAsync(Pr + 51);
        var elsewhere = await TryCreateAsync(Pr + 51, "another-vault");

        Assert.Contains("links no PBI that PowerLoom has", noPbi.Problem!.Detail);
        Assert.Contains("has no open comments to fix and no open work items linked", nothing.Problem!.Detail);
        Assert.Contains("isn't a pull request of vault another-vault", elsewhere.Problem!.Detail);
        Assert.Empty(await FixTasksOfAsync(Pr + 50));
        Assert.Empty(await FixTasksOfAsync(Pr + 51));
    }

    [Fact]
    public async Task The_endpoint_makes_the_task_and_refuses_with_the_reason()
    {
        await SeedReviewAsync(Pr + 60, [Pbi]);

        var made = await host.Host.PostJson(new ReviewFixTaskRequest(PowerLoomHost.Vault), $"/api/reviews/{Pr + 60}/fix-task").Receive<ReviewFixResult>();
        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new ReviewFixTaskRequest("another-vault")).ToUrl($"/api/reviews/{Pr + 60}/fix-task");
            scenario.StatusCodeShouldBe(404);
        });

        Assert.Equal((Pbi, 2), (made!.PbiId, made.Comments.Count));
        Assert.Contains("isn't a pull request of vault another-vault", await refused.ReadAsTextAsync());
    }

    // User decision 2026-11-30: a flow Coordinator's call (its run) makes the review's fix task a worker task of its execution, for a review of the
    // execution's PBI or work branch only.
    [Fact]
    public async Task A_Coordinators_fix_task_is_a_worker_task_of_its_execution_under_its_own_task_for_a_review_of_its_PBI()
    {
        await SeedReviewAsync(Pr + 90, [Pbi]);

        var started = await OrchestratedTestExecution.StartAsync(host, "auto", Pbi, withFixNode: true);
        var made = await CreateForRunAsync(Pr + 90, started.RunId);

        Assert.True(made.Ok, made.Problem?.Detail);

        var task = await LoadAsync(made.Value.TaskId);

        Assert.Equal((started.EntryId, started.ExecutionId, ItemKinds.Fix, Pbi), (task.ParentId, task.FlowExecutionId, task.Kind, task.PbiId));
        Assert.DoesNotContain("flowNodeId", task.Data ?? "");
    }

    [Fact]
    public async Task A_Coordinators_fix_task_is_made_for_a_review_on_its_PBIs_work_branch_too_and_for_no_other_review()
    {
        await SeedWorkItemAsync(Pbi + 5, "Product Backlog Item");
        await SeedReviewAsync(Pr + 91, [Pbi + 5], sourceRef: "refs/heads/feature/work-branch");
        await SeedReviewAsync(Pr + 92, [Pbi + 5], sourceRef: "refs/heads/feature/elsewhere");
        await SetWorkBranchAsync(Pbi, "feature/work-branch");

        var started = await OrchestratedTestExecution.StartAsync(host, "auto", Pbi, withFixNode: true);
        var onBranch = await CreateForRunAsync(Pr + 91, started.RunId);
        var other = await CreateForRunAsync(Pr + 92, started.RunId);

        Assert.True(onBranch.Ok, onBranch.Problem?.Detail);
        Assert.Equal(started.EntryId, (await LoadAsync(onBranch.Value.TaskId)).ParentId);
        Assert.Equal(403, other.Problem!.Status);
        Assert.Contains($"Pull request {Pr + 92} is no review of this flow execution's PBI or work branch", other.Problem.Detail);
        Assert.Empty(await FixTasksOfAsync(Pr + 92));
    }

    [Fact]
    public async Task An_Ask_flows_Coordinator_gets_the_fix_task_only_once_a_person_approved_the_fix_agent_for_its_execution()
    {
        await SeedReviewAsync(Pr + 94, [Pbi]);
        await OrchestratedTestExecution.SeedFixAgentAsync(host);

        var started = await OrchestratedTestExecution.StartAsync(host, "ask", Pbi, withFixNode: true);
        var before = await CreateForRunAsync(Pr + 94, started.RunId);

        await SeedApprovalAsync(started, "Approve");

        var approved = await CreateForRunAsync(Pr + 94, started.RunId);

        Assert.Equal(409, before.Problem!.Status);
        Assert.Contains("has not approved the agent that takes fix tasks", before.Problem.Detail);
        Assert.True(approved.Ok, approved.Problem?.Detail);
        Assert.Equal(started.EntryId, (await LoadAsync(approved.Value.TaskId)).ParentId);
    }

    [Fact]
    public async Task A_rejected_approval_or_one_another_worker_got_does_not_open_the_Ask_gate()
    {
        await SeedReviewAsync(Pr + 95, [Pbi]);
        await OrchestratedTestExecution.SeedFixAgentAsync(host);

        var started = await OrchestratedTestExecution.StartAsync(host, "ask", Pbi, withFixNode: true);

        await SeedApprovalAsync(started, "Reject");
        await SeedApprovalAsync(started, "Approve", OrchestratedTestExecution.Builder);

        var refused = await CreateForRunAsync(Pr + 95, started.RunId);

        Assert.Equal(409, refused.Problem!.Status);
        Assert.Empty(await FixTasksOfAsync(Pr + 95));
    }

    [Fact]
    public async Task A_fix_task_for_a_run_that_is_no_running_Coordinator_is_refused_and_a_person_s_call_makes_a_task_of_no_execution()
    {
        await SeedReviewAsync(Pr + 93, [Pbi]);

        var started = await OrchestratedTestExecution.StartAsync(host, "auto", Pbi, withFixNode: true);
        var refused = await CreateForRunAsync(Pr + 93, started.RunId + 100_000);
        var person = await CreateAsync(Pr + 93);
        var task = await LoadAsync(person.TaskId);

        Assert.Equal(403, refused.Problem!.Status);
        Assert.Contains("is no running Coordinator of an orchestrated flow execution", refused.Problem.Detail);
        Assert.Equal((null, null), (task.ParentId, task.FlowExecutionId));
    }

    [Fact]
    public async Task A_Coordinators_fix_task_is_pinned_to_the_flows_fix_agent_and_made_by_its_run_not_by_the_user()
    {
        await SeedReviewAsync(Pr + 96, [Pbi]);

        var started = await OrchestratedTestExecution.StartAsync(host, "auto", Pbi, withFixNode: true);
        var made = await CreateForRunAsync(Pr + 96, started.RunId);
        var task = await LoadAsync(made.Value!.TaskId);

        Assert.Equal($"agent:{OrchestratedTestExecution.FixAgent}", task.Assignee);
        Assert.Equal(started.RunId, task.CreatedByRun);
        Assert.Equal("agent", ItemData.StringOf(task.Data, ItemData.CreatedBy));
    }

    [Fact]
    public async Task A_Coordinators_fix_task_is_refused_when_no_node_of_its_flow_takes_fix_tasks_and_makes_no_task()
    {
        await SeedReviewAsync(Pr + 97, [Pbi]);

        var started = await OrchestratedTestExecution.StartAsync(host, "auto", Pbi);
        var refused = await CreateForRunAsync(Pr + 97, started.RunId);

        Assert.Equal(409, refused.Problem!.Status);
        Assert.Contains("No agent node of this flow takes fix tasks", refused.Problem.Detail);
        Assert.Empty(await FixTasksOfAsync(Pr + 97));
    }

    [Fact]
    public async Task A_person_s_fix_task_stays_for_any_agent_and_made_by_the_user()
    {
        await SeedReviewAsync(Pr + 98, [Pbi]);

        var task = await LoadAsync((await CreateAsync(Pr + 98)).TaskId);

        Assert.Equal("agent:*", task.Assignee);
        Assert.Equal("user", ItemData.StringOf(task.Data, ItemData.CreatedBy));
    }

    [Fact]
    public async Task The_open_work_items_the_comments_link_go_into_the_task_next_to_the_comments_and_closed_ones_are_left_out()
    {
        const int first = Pbi + 100;

        await SeedReviewAsync(Pr + 70, [Pbi]);
        await SeedLinkedAsync(Pr + 70, first, "New");
        await SeedLinkedAsync(Pr + 70, first + 1, "To Do");
        await SeedLinkedAsync(Pr + 70, first + 2, "Done", PipelineStatus.Closed);
        await SeedLinkedAsync(Pr + 70, first + 3, "Resolved");
        await SeedLinkedAsync(Pr + 70, first + 4, "Active", PipelineStatus.Closed);
        await LinkAsync(Pr + 70, first, thread: 2);

        var made = await CreateAsync(Pr + 70);
        var task = await LoadAsync(made.TaskId);
        var body = task.Body!.Replace("\r\n", "\n");

        Assert.Equal([first, first + 1], made.WorkItems);
        Assert.Equal(2, made.Comments.Count);
        Assert.Equal("Fix 2 review comments and 2 linked work items of PR 73072: Archive expired orders", task.Title);
        Assert.Contains($"Linked work items (2): WI-{first}, WI-{first + 1}", body);
        Assert.Equal([$"RC-{Pr + 70}-001", $"RC-{Pr + 70}-002", $"WI-{first}", $"WI-{first + 1}"], ReviewFixNote.IdsIn(task.Body));
    }

    [Fact]
    public async Task Linked_work_items_alone_make_a_task_and_one_an_open_fix_task_of_any_review_has_is_left_out()
    {
        const int item = Pbi + 200;

        await SeedReviewAsync(Pr + 80, [Pbi], comments: false);
        await SeedReviewAsync(Pr + 81, [Pbi], comments: false);
        await SeedLinkedAsync(Pr + 80, item, "New");
        await LinkAsync(Pr + 81, item);

        var made = await CreateAsync(Pr + 80);
        var task = await LoadAsync(made.TaskId);
        var refused = await TryCreateAsync(Pr + 81);

        Assert.Equal([item], made.WorkItems);
        Assert.Empty(made.Comments);
        Assert.Equal("Fix 1 linked work item of PR 73082: Archive expired orders", task.Title);
        Assert.StartsWith("Fix the work items linked in the comments of PR 73082", task.Body);
        Assert.DoesNotContain("Comments (", task.Body);
        Assert.Contains($"Every open comment and linked work item of pull request {Pr + 81} is in an open fix task already ({made.TaskId}).", refused.Problem!.Detail);

        await SetStatusAsync(made.TaskId, ItemStatus.Done);

        Assert.Equal([item], (await CreateAsync(Pr + 81)).WorkItems);
    }

    private async Task SeedLinkedAsync(int prId, int adoId, string adoState, PipelineStatus status = PipelineStatus.New)
    {
        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.WorkItems.Add(new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, ParentId = Pbi, Type = "Task", Title = $"[BUG] {adoId}", DescriptionMd = "Steps", AcceptanceCriteriaMd = "Works", AdoState = adoState, Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = status, SyncedAt = DateTime.UtcNow });
            await db.SaveChangesAsync();
        }

        await LinkAsync(prId, adoId);
    }

    private async Task LinkAsync(int prId, int adoId, int thread = 1)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.PrCommentWorkItems.Add(new PrCommentWorkItem { PrId = prId, ThreadId = thread, CommentId = 1, WorkItemId = adoId, PbiId = Pbi });
        await db.SaveChangesAsync();
    }

    private async Task<ReviewFixResult> CreateAsync(int prId)
    {
        var made = await TryCreateAsync(prId);

        Assert.True(made.Ok, made.Problem?.Detail);

        return made.Value;
    }

    private async Task<PowerLoom.Contracts.Outcome<ReviewFixResult>> TryCreateAsync(int prId, string vault = PowerLoomHost.Vault)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<ReviewFixTasks>().CreateAsync(vault, prId, CancellationToken.None);
    }

    private async Task<PowerLoom.Contracts.Outcome<ReviewFixResult>> CreateForRunAsync(int prId, long runId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<ReviewFixTasks>().CreateAsync(PowerLoomHost.Vault, prId, runId, CancellationToken.None);
    }

    // What the runner's askWorkerApproval writes and a person's click answers: the worker approval question of the execution's entry node.
    private async Task SeedApprovalAsync(StartedExecution started, string decision, string workerId = OrchestratedTestExecution.FixAgent)
    {
        using var scope = host.Host.Services.CreateScope();
        var data = System.Text.Json.JsonSerializer.Serialize(new { workerApproval = new { executionId = started.ExecutionId, nodeId = "lead", workerId }, answer = new { values = new { decision }, by = "human" } });

        scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Add(new LocalItem { Id = OrchestratedTestExecution.NewId("Q"), Kind = ItemKinds.Question, FlowExecutionId = started.ExecutionId, ParentId = started.EntryId, Vault = PowerLoomHost.Vault, Title = "Approve the agent", Status = ItemStatus.Answered, Assignee = "human", Data = data, HeldBy = "[]" });
        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().SaveChangesAsync();
    }

    private async Task SetWorkBranchAsync(int adoId, string branch)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.Where(item => item.AdoId == adoId).ExecuteUpdateAsync(set => set.SetProperty(item => item.WorkBranch, branch));
    }

    private async Task<LocalItem> LoadAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task<List<LocalItem>> FixTasksOfAsync(int prId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().Where(item => item.Kind == ItemKinds.Fix && item.Body!.Contains($"review-fix pr={prId} ")).ToListAsync();
    }

    private async Task SetStatusAsync(string taskId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    private async Task AddCommentAsync(int prId, int number, ReviewCommentStatus status, string body)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.ReviewComments.Add(Comment(prId, number, status, body));
        await db.SaveChangesAsync();
    }

    private async Task AddManyCommentsAsync(int prId, int count, int size)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.ReviewComments.AddRange(Enumerable.Range(1, count).Select(number => Comment(prId, number, ReviewCommentStatus.Open, new string('x', size), new string('y', size))));
        await db.SaveChangesAsync();
    }

    private async Task SeedWorkItemAsync(int adoId, string type)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (!await db.WorkItems.AnyAsync(item => item.AdoId == adoId))
            db.WorkItems.Add(new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, Type = type, Title = $"Linked {type} {adoId}", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });

        await db.SaveChangesAsync();
    }

    private async Task SeedReviewAsync(int prId, int[] linked, bool comments = true, string sourceRef = "refs/heads/feature/archive")
    {
        await SeedWorkItemAsync(Pbi, "Product Backlog Item");

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.PullRequests.Add(new PullRequest { Id = prId, Vault = PowerLoomHost.Vault, RepoId = "fix-repo", RepoName = "Orders", Title = "Archive expired orders", SourceRef = sourceRef, TargetRef = "refs/heads/main", SourceCommit = "c1", WorkItemIds = System.Text.Json.JsonSerializer.Serialize(linked), Url = "https://example.invalid", IsListed = true, Iteration = 1 });
        db.CodeReviews.Add(new CodeReview { PrId = prId, Status = ReviewStatus.Active });
        await db.SaveChangesAsync();

        if (!comments)
            return;

        db.ReviewComments.AddRange(
            Comment(prId, 1, ReviewCommentStatus.Answered, "The query loads every order.", "Fix it, filter in SQL.", "src/Archive.cs", 12, 12, ReviewSeverity.Major),
            Comment(prId, 2, ReviewCommentStatus.Open, "Rename Run.", null, "src/Archive.cs", 30, 34, ReviewSeverity.Nit),
            Comment(prId, 3, ReviewCommentStatus.Withdrawn, "Withdrawn point."),
            Comment(prId, 4, ReviewCommentStatus.Fixed, "Fixed point."),
            Comment(prId, 5, ReviewCommentStatus.Outdated, "Outdated point."));
        await db.SaveChangesAsync();
    }

    private static ReviewComment Comment(int prId, int number, ReviewCommentStatus status, string body, string? answer = null, string file = "src/Other.cs", int start = 1, int end = 1, ReviewSeverity severity = ReviewSeverity.Minor)
    {
        return new ReviewComment { Id = $"RC-{prId}-{number:000}", PrId = prId, Commit = "c1", FilePath = file, StartLine = start, EndLine = end, BodyMd = body, CodeSnippet = "", SnippetStartLine = start, Severity = severity, Status = status, AnswerMd = answer };
    }
}
