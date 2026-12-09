using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Coordinator;
using PowerLoom.Features.Flows.Coordinator.Models;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Tasks.CloseItem.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using System.Text.Json;

namespace PowerLoom.Api.Tests.Flows;

// User decision 2026-11-30: a worker's hand-off to the next node of an orchestrated flow (planning to implementation) is held as a question
// instead of starting that node. Approving it, as the Coordinator on Auto or a person on Ask, writes the next node's task with the hand-off's
// package, as a task of the Coordinator's own; rejecting it writes nothing. The hold is what the runner's workerHandOffHold writes.
[Collection(PowerLoomCollection.Name)]
public sealed class WorkerHandOffTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Planner = OrchestratedTestExecution.Planner;
    private const string Builder = OrchestratedTestExecution.Builder;
    private const string Why = "The plan covers the task's done criteria.";
    private const string Form = """{"fields":[{"id":"decision","label":"Decision","kind":"buttons","options":["Approve","Reject"],"required":true,"default":null}]}""";
    private const string Package = "The plan is written: three phases, tests first.";

    public Task InitializeAsync() => OrchestratedTestExecution.SeedAgentsAsync(host);

    public Task DisposeAsync() => OrchestratedTestExecution.CleanUpAsync(host);

    [Fact]
    public async Task The_Coordinator_approves_a_hand_off_on_Auto_and_the_next_task_starts_as_its_own_worker_task_with_the_package()
    {
        var held = await HoldAsync(RunConfigs.Auto);

        var (status, body) = await ResolveAsync(held.RunId, new CoordinatorResolveRequest(held.Hold, CoordinatorActions.Approve, Why));
        var resolved = JsonSerializer.Deserialize<CoordinatorResolved>(body, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        var started = await LoadAsync(resolved.StartedTask!);
        var hold = await LoadAsync(held.Hold);
        var handoff = await HandoffsToAsync(started.Id);
        var decision = Assert.Single(CoordinationData.Of((await LoadAsync(held.EntryId)).Data).Decisions);

        Assert.Equal(200, status);
        Assert.Equal((held.Hold, "answered"), (resolved.ItemId, resolved.Status));
        Assert.Equal((ItemStatus.Answered, "coordinator"), (hold.Status, ItemAnswers.Read(hold.Data)!.By));
        Assert.Equal((held.EntryId, held.ExecutionId, $"agent:{Builder}", ItemStatus.Open), (started.ParentId, started.FlowExecutionId, started.Assignee, started.Status));
        Assert.Equal($"{held.ExecutionId}:build", ItemData.StringOf(started.Data, "key"));
        Assert.Equal(new[] { (held.PlanTask, Planner, "continue", Package) }, handoff);
        Assert.Equal((CoordinatorActions.Approve, held.Hold, true, Why), (decision.Resolved!.Action, decision.Resolved.ItemId, decision.Assumption, decision.Why));
        Assert.Equal(resolved.StartedTask, ItemData.StringOf(hold.Data, "startedTask"));
        Assert.Contains(started.Id, ItemData.StringsOf((await LoadAsync(held.EntryId)).Data, "dependsOn"));
    }

    [Fact]
    public async Task The_entry_waits_for_the_started_task_when_a_person_approves_on_Ask_so_it_is_not_woken_to_find_it_running()
    {
        var held = await HoldAsync(RunConfigs.Ask);

        await CloseAsync(held.Hold, AnswerOf("Approve"), FactProposalGuard.Person);

        var started = Assert.Single(await TasksOfNodeAsync(held.ExecutionId, "build"));

        Assert.Equal([started], ItemData.StringsOf((await LoadAsync(held.EntryId)).Data, "dependsOn"));
    }

    [Fact]
    public async Task Answer_is_refused_for_a_hand_off_whatever_the_form_says_so_the_cap_and_the_start_rule_are_never_skipped()
    {
        var held = await HoldAsync(RunConfigs.Auto);
        var answers = new Dictionary<string, JsonElement> { ["decision"] = JsonSerializer.SerializeToElement("Approve") };

        var (status, body) = await ResolveAsync(held.RunId, new CoordinatorResolveRequest(held.Hold, CoordinatorActions.Answer, Why, "Approve", answers));

        Assert.Equal(400, status);
        Assert.Contains("approve or dismiss it", body);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(held.Hold)).Status);
        Assert.Empty(await TasksOfNodeAsync(held.ExecutionId, "build"));
    }

    [Fact]
    public async Task An_approval_that_starts_nothing_is_refused_whole_for_the_Coordinator_and_for_a_person_and_the_question_stays_open()
    {
        var unreadable = await HoldAsync(RunConfigs.Auto, brokenPackage: true);
        var notAnEdge = await HoldAsync(RunConfigs.Ask, toNodeId: "lead");
        var foreign = await HoldAsync(RunConfigs.Ask, markExecutionId: "FX-OTHER");

        var (coordinator, body) = await ResolveAsync(unreadable.RunId, new CoordinatorResolveRequest(unreadable.Hold, CoordinatorActions.Approve, Why));
        var edge = await CloseAsync(notAnEdge.Hold, AnswerOf("Approve"), FactProposalGuard.Person);
        var other = await CloseAsync(foreign.Hold, AnswerOf("Approve"), FactProposalGuard.Person);

        Assert.Equal(409, coordinator);
        Assert.Contains("can't be approved", body);
        Assert.Equal((409, 409), (edge, other));

        foreach (var held in new[] { unreadable, notAnEdge, foreign })
        {
            var hold = await LoadAsync(held.Hold);

            Assert.Equal((ItemStatus.Open, null), (hold.Status, ItemAnswers.Read(hold.Data)?.By));
            Assert.Empty(await TasksOfNodeAsync(held.ExecutionId, "build"));
        }

        Assert.Empty(CoordinationData.Of((await LoadAsync(unreadable.EntryId)).Data).Decisions);
    }

    [Fact]
    public async Task A_cancelled_execution_dismisses_its_open_hand_offs_and_an_approval_after_it_is_refused()
    {
        var held = await HoldAsync(RunConfigs.Ask);

        await host.Host.Scenario(scenario => scenario.Post.Json(new { vault = PowerLoomHost.Vault }).ToUrl($"/api/flow-executions/{held.ExecutionId}/cancel"));

        var hold = await LoadAsync(held.Hold);
        var late = await CloseAsync(held.Hold, AnswerOf("Approve"), FactProposalGuard.Person);

        Assert.Equal(ItemStatus.Dismissed, hold.Status);
        Assert.Equal(409, late);
        Assert.Empty(await TasksOfNodeAsync(held.ExecutionId, "build"));
    }

    [Fact]
    public async Task An_approval_for_an_execution_that_ended_without_dismissing_it_is_refused_with_the_reason()
    {
        var held = await HoldAsync(RunConfigs.Ask);

        await CancelExecutionAsync(held.ExecutionId);

        var late = await CloseAsync(held.Hold, AnswerOf("Approve"), FactProposalGuard.Person);

        Assert.Equal(409, late);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(held.Hold)).Status);
        Assert.Empty(await TasksOfNodeAsync(held.ExecutionId, "build"));
    }

    [Fact]
    public async Task An_execution_that_finishes_dismisses_the_hand_offs_nobody_approved()
    {
        var held = await HoldAsync(RunConfigs.Auto);

        await using (var scope = host.Host.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            await db.LocalItems.Where(item => item.Id == held.EntryId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Done));
            await scope.ServiceProvider.GetRequiredService<FlowAdvancer>().AdvanceAsync(held.ExecutionId, CancellationToken.None);
        }

        Assert.Equal(ItemStatus.Dismissed, (await LoadAsync(held.Hold)).Status);
    }

    [Fact]
    public async Task The_Coordinator_rejects_a_hand_off_with_a_dismissal_and_nothing_starts()
    {
        var held = await HoldAsync(RunConfigs.Auto);
        var before = await TasksOfNodeAsync(held.ExecutionId, "build");

        var (status, _) = await ResolveAsync(held.RunId, new CoordinatorResolveRequest(held.Hold, CoordinatorActions.Dismiss, "The plan misses the migration."));

        Assert.Equal(200, status);
        Assert.Equal(ItemStatus.Dismissed, (await LoadAsync(held.Hold)).Status);
        Assert.Equal(before, await TasksOfNodeAsync(held.ExecutionId, "build"));
    }

    [Fact]
    public async Task Approve_is_refused_for_an_item_that_is_no_hand_off_and_the_item_stays_open()
    {
        var held = await HoldAsync(RunConfigs.Auto);
        var question = await SeedQuestionAsync(held, """{"why":"Which cut-off?","options":["7 days","30 days"]}""");

        var (status, body) = await ResolveAsync(held.RunId, new CoordinatorResolveRequest(question, CoordinatorActions.Approve, Why));

        Assert.Equal(409, status);
        Assert.Contains("is no worker's hand-off", body);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(question)).Status);
    }

    [Fact]
    public async Task A_person_approves_a_hand_off_on_Ask_and_a_chat_may_not()
    {
        var held = await HoldAsync(RunConfigs.Ask);
        var answer = AnswerOf("Approve");

        var chat = await CloseAsync(held.Hold, answer, actor: "chat:claude-code");
        var tasksBefore = await TasksOfNodeAsync(held.ExecutionId, "build");
        var person = await CloseAsync(held.Hold, answer, actor: FactProposalGuard.Person);
        var started = await TasksOfNodeAsync(held.ExecutionId, "build");

        Assert.Equal(403, chat);
        Assert.Empty(tasksBefore);
        Assert.Equal(200, person);
        Assert.Equal(held.EntryId, (await LoadAsync(Assert.Single(started))).ParentId);
    }

    [Fact]
    public async Task A_person_who_rejects_it_on_Ask_starts_nothing_and_neither_does_an_approval_after_the_execution_ended()
    {
        var rejected = await HoldAsync(RunConfigs.Ask);
        var late = await HoldAsync(RunConfigs.Ask);

        await CloseAsync(rejected.Hold, AnswerOf("Reject"), FactProposalGuard.Person);
        await CancelExecutionAsync(late.ExecutionId);
        await CloseAsync(late.Hold, AnswerOf("Approve"), FactProposalGuard.Person);

        Assert.Empty(await TasksOfNodeAsync(rejected.ExecutionId, "build"));
        Assert.Empty(await TasksOfNodeAsync(late.ExecutionId, "build"));
    }

    [Fact]
    public void Approvals_of_one_execution_are_capped_apart_from_answers_and_dismissals_and_the_cap_ends_no_task()
    {
        var approved = Enumerable.Range(1, CoordinatorCaps.MaxHandOffApprovalsPerExecution).Select(number => Resolved($"Q-1-{number:000}", CoordinatorActions.Approve));
        var record = new CoordinationRecord(1, null, [.. approved]);
        var answers = new CoordinationRecord(1, null, [.. Enumerable.Range(1, CoordinatorCaps.MaxResolutionsPerExecution).Select(number => Resolved($"Q-2-{number:000}", CoordinatorActions.Answer))]);

        Assert.Contains("approved 10 hand-offs", CoordinatorCaps.ProblemOf(record, CoordinatorActions.Approve, "XT-1-002")!.Detail);
        Assert.Null(CoordinatorCaps.ProblemOf(record, CoordinatorActions.Answer, "XT-1-002"));
        Assert.Null(CoordinatorCaps.ProblemOf(answers, CoordinatorActions.Approve, "XT-1-002"));
        Assert.False(CoordinatorCaps.EndsTheRaisingTask(record, CoordinatorActions.Approve, "XT-1-002"));
    }

    private static CoordinationDecision Resolved(string itemId, string action) => new("Decided", "Why", true, 1, DateTime.UtcNow, new CoordinatorAction(itemId, action, "XT-1-002"));

    private static CloseRequest AnswerOf(string decision) => new(null, CloseDecision.Answer, null, false, Answers: new Dictionary<string, JsonElement> { ["decision"] = JsonSerializer.SerializeToElement(decision) });

    // An execution of Lead (entry) -> Planner -> Builder, the entry's task running, the planner's task done and its hand-off held.
    private async Task<HeldHandOff> HoldAsync(string approval, bool brokenPackage = false, string toNodeId = "build", string? markExecutionId = null)
    {
        var started = await OrchestratedTestExecution.StartAsync(host, approval);

        await using var scope = host.Host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var planTask = NewId("XT");

        db.LocalItems.Add(new LocalItem { Id = planTask, Kind = ItemKinds.Research, FlowExecutionId = started.ExecutionId, ParentId = started.EntryId, Vault = PowerLoomHost.Vault, Title = "Plan the fix", Status = ItemStatus.Done, Assignee = $"agent:{Planner}", Data = """{"flowNodeId":"plan"}""", HeldBy = "[]" });
        await db.SaveChangesAsync();

        var planRun = new AgentRun { ItemId = planTask, Stage = Planner, Outcome = RunOutcome.Success, EndedAt = DateTime.UtcNow };

        db.AgentRuns.Add(planRun);
        await db.SaveChangesAsync();

        var hold = NewId("Q");

        db.LocalItems.Add(new LocalItem { Id = hold, Kind = ItemKinds.Question, FlowExecutionId = started.ExecutionId, ParentId = planTask, Vault = PowerLoomHost.Vault, Title = "Start Build: Build the plan", Status = ItemStatus.Open, Assignee = "human", Data = HoldData(markExecutionId ?? started.ExecutionId, planTask, planRun.Id, brokenPackage, toNodeId), HeldBy = "[]" });
        await db.SaveChangesAsync();

        return new HeldHandOff(started.ExecutionId, started.EntryId, started.RunId, planTask, hold);
    }

    private static string HoldData(string executionId, string planTask, long planRunId, bool brokenPackage, string toNodeId)
    {
        var item = new
        {
            alias = (string?)null, prefix = "XT", pbiId = (int?)null, kind = ItemKinds.Test, vault = PowerLoomHost.Vault, parentId = planTask, flowExecutionId = executionId, title = "Build the plan", status = "open", assignee = "agent:*", body = "Build it",
            data = new { dependsOn = new[] { planTask }, depth = 1 }, output = true, createdByRun = true, uniqueKey = false, waits = new[] { planTask },
            flow = new { joins = true, nodeKey = $"{executionId}:build", predecessorKeys = Array.Empty<string>(), approvalFromTaskId = (string?)null, nodeAssignee = $"agent:{Builder}", nodeData = new { flowNodeId = "build", key = $"{executionId}:build" }, notNodeData = new { flowNodeId = "build" } },
            handoff = new { fromTaskId = planTask, fromAgent = Planner, toKind = "agent", intent = "continue", gate = "none", body = Package, refs = new { results = Array.Empty<string>(), items = Array.Empty<string>(), notes = Array.Empty<string>() } },
        };
        var mark = new { executionId, fromTaskId = planTask, fromNodeId = "plan", toNodeId, toAgent = Builder, toKind = ItemKinds.Test, runId = planRunId, item = brokenPackage ? (object)new { } : item };

        return JsonSerializer.Serialize(new { why = "The plan is done", options = new[] { "Approve", "Reject" }, form = JsonDocument.Parse(Form).RootElement, workerHandOff = mark }, new JsonSerializerOptions(JsonSerializerDefaults.Web));
    }

    private async Task<string> SeedQuestionAsync(HeldHandOff held, string data)
    {
        await using var scope = host.Host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var id = NewId("Q");

        db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Question, FlowExecutionId = held.ExecutionId, ParentId = held.PlanTask, Vault = PowerLoomHost.Vault, Title = "Which cut-off?", Status = ItemStatus.Open, Assignee = "human", Data = data, HeldBy = "[]" });
        await db.SaveChangesAsync();

        return id;
    }

    private async Task<(int Status, string Body)> ResolveAsync(long runId, CoordinatorResolveRequest request)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"/api/runs/{runId}/coordinator/resolve");
            scenario.IgnoreStatusCode();
        });

        return (result.Context.Response.StatusCode, await result.ReadAsTextAsync());
    }

    private async Task<int> CloseAsync(string itemId, CloseRequest request, string actor)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.WithRequestHeader(FactProposalGuard.ActorHeader, actor);
            scenario.Post.Json(request).ToUrl($"/api/items/{itemId}/close");
            scenario.IgnoreStatusCode();
        });

        return result.Context.Response.StatusCode;
    }

    private async Task CancelExecutionAsync(string executionId)
    {
        await using var scope = host.Host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.FlowExecutions.Where(row => row.Id == executionId).ExecuteUpdateAsync(set => set.SetProperty(row => row.Status, FlowStatuses.Cancelled));
    }

    private async Task<List<string>> TasksOfNodeAsync(string executionId, string nodeId)
    {
        await using var scope = host.Host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var key = $"{executionId}:{nodeId}";

        return await db.Database.SqlQuery<string>($"select id as \"Value\" from local_item where data->>'key' = {key} order by id").ToListAsync();
    }

    private async Task<(string From, string Agent, string Intent, string Body)[]> HandoffsToAsync(string itemId)
    {
        await using var scope = host.Host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var rows = await db.Database.SqlQuery<HandoffRow>($"select from_task_id as \"FromTaskId\", from_agent as \"FromAgent\", intent as \"Intent\", body as \"Body\" from handoff where to_item_id = {itemId}").ToListAsync();

        return [.. rows.Select(row => (row.FromTaskId, row.FromAgent, row.Intent, row.Body))];
    }

    private async Task<LocalItem> LoadAsync(string id)
    {
        await using var scope = host.Host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private static string NewId(string prefix) => OrchestratedTestExecution.NewId(prefix);

    private sealed record HeldHandOff(string ExecutionId, string EntryId, long RunId, string PlanTask, string Hold);

    private sealed record HandoffRow(string FromTaskId, string FromAgent, string Intent, string Body);
}
