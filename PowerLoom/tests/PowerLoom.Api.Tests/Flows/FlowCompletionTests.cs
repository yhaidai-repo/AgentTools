using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Flows;

// An execution that ends Done marks its PBI done and asks the person's hours once (user decision 2026-11-27); a cancelled one does
// neither. The agent is disabled, so the tests end the tasks as the runner would.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowCompletionTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Worker = "completion-worker";
    private const string Work = "completion-work";
    private const int DoneAdoId = 70611;
    private const int CancelledAdoId = 70612;
    private const int ClosedAdoId = 70613;
    private const int RerunAdoId = 70614;
    private const int FactsAdoId = 70615;
    private const int QuestionAdoId = 70616;
    private const string LooseTaskId = "FC-LOOSE-001";
    private const string ItemIdPrefix = "FC-OPEN-";
    private const string FactData = """{"fact":{"claim":"A claim"}}""";

    private readonly FlowTestAdo _ado = new();

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await SeedAgentAsync(db);
        await _ado.EnableAsync(db);

        foreach (var id in new[] { DoneAdoId, CancelledAdoId, ClosedAdoId, RerunAdoId, FactsAdoId, QuestionAdoId })
            await SeedPbiAsync(db, id);
    }

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await FlowTestExecutions.CancelActiveAsync(db);
        await db.Database.ExecuteSqlAsync($"DELETE FROM local_item WHERE id LIKE {ItemIdPrefix + "%"}");
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Worker}");
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task A_done_execution_marks_its_PBI_done_and_asks_the_hours_once()
    {
        var execution = await RunAsync("Completion done", NewTaskOn(DoneAdoId));

        await EndThroughRunnerAsync(execution.ItemId!);
        await AdvanceAsync(execution.Id);
        await AdvanceAsync(execution.Id);

        var question = Assert.Single(await QuestionsAsync(execution.Id));

        Assert.Equal((PipelineStatus.Done, FlowStatuses.Done), (await PbiStatusAsync(DoneAdoId), await ExecutionStatusAsync(execution.Id)));
        Assert.Equal(["flow"], await DoneActorsAsync(DoneAdoId));
        Assert.Equal((ItemKinds.Human, (int?)DoneAdoId, PowerLoomHost.Vault, ItemStatus.Open), (question.Kind, question.PbiId, question.Vault, question.Status));
        Assert.Equal($"How many hours did you spend on Completion PBI {DoneAdoId}?", question.Title);
        AssertAsksHours(question, execution.Id, DoneAdoId, execution.ItemId!);
    }

    [Fact]
    public async Task A_cancelled_execution_leaves_the_PBI_and_asks_nothing()
    {
        var execution = await RunAsync("Completion cancelled", NewTaskOn(CancelledAdoId));
        var before = await PbiStatusAsync(CancelledAdoId);

        await SetTaskStatusAsync(execution.ItemId!, ItemStatus.Cancelled);
        await AdvanceAsync(execution.Id);

        Assert.Equal(FlowStatuses.Cancelled, await ExecutionStatusAsync(execution.Id));
        Assert.Equal(before, await PbiStatusAsync(CancelledAdoId));
        Assert.Empty(await QuestionsAsync(execution.Id));
    }

    [Fact]
    public async Task A_closed_PBI_stays_closed_and_its_hours_are_still_asked()
    {
        var execution = await RunAsync("Completion closed", NewTaskOn(ClosedAdoId));

        await SetPbiStatusAsync(ClosedAdoId, PipelineStatus.Closed);
        await EndThroughRunnerAsync(execution.ItemId!);
        await AdvanceAsync(execution.Id);

        Assert.Equal(PipelineStatus.Closed, await PbiStatusAsync(ClosedAdoId));
        Assert.Single(await QuestionsAsync(execution.Id));
    }

    [Fact]
    public async Task A_rerun_that_ends_done_again_asks_no_second_question()
    {
        var execution = await RunAsync("Completion rerun", NewTaskOn(RerunAdoId));

        await EndThroughRunnerAsync(execution.ItemId!);
        await AdvanceAsync(execution.Id);
        await PostAsync<FlowExecutionView>($"/api/flow-executions/{execution.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault, NodeIds: ["work"]));
        await EndThroughRunnerAsync(execution.ItemId!);
        await AdvanceAsync(execution.Id);

        Assert.Equal(FlowStatuses.Done, await ExecutionStatusAsync(execution.Id));
        Assert.Single(await QuestionsAsync(execution.Id));
        Assert.Equal(["flow"], await DoneActorsAsync(RerunAdoId));
    }

    [Fact]
    public async Task A_done_execution_on_a_task_without_a_PBI_asks_nothing()
    {
        await SeedLooseTaskAsync();

        var execution = await RunAsync("Completion loose", new FlowTargetInput("task", null, LooseTaskId));

        await EndThroughRunnerAsync(LooseTaskId);
        await AdvanceAsync(execution.Id);

        Assert.Equal(FlowStatuses.Done, await ExecutionStatusAsync(execution.Id));
        Assert.Empty(await QuestionsAsync(execution.Id));
    }

    // A fact proposal is vault upkeep (user decision 2026-12-08, P39): it never keeps an execution running, a plain question does.
    [Fact]
    public async Task An_execution_finishes_done_while_only_fact_proposals_are_open_and_the_PBI_is_marked_done()
    {
        var execution = await RunAsync("Completion facts", NewTaskOn(FactsAdoId));

        await SeedOpenQuestionsAsync(execution.Id, FactsAdoId, ("001", FactData), ("002", FactData));
        await EndThroughRunnerAsync(execution.ItemId!);
        await AdvanceAsync(execution.Id);

        Assert.Equal(FlowStatuses.Done, await ExecutionStatusAsync(execution.Id));
        Assert.Equal(PipelineStatus.Done, await PbiStatusAsync(FactsAdoId));
        Assert.Equal(2, await OpenQuestionCountAsync(execution.Id));
    }

    [Fact]
    public async Task An_open_plain_question_keeps_the_execution_running()
    {
        var execution = await RunAsync("Completion question", NewTaskOn(QuestionAdoId));

        await SeedOpenQuestionsAsync(execution.Id, QuestionAdoId, ("003", FactData), ("004", "{}"));
        await EndThroughRunnerAsync(execution.ItemId!);
        await AdvanceAsync(execution.Id);

        Assert.Equal(FlowStatuses.Running, await ExecutionStatusAsync(execution.Id));
        Assert.NotEqual(PipelineStatus.Done, await PbiStatusAsync(QuestionAdoId));
    }

    private static void AssertAsksHours(LocalItem question, string executionId, int? pbiId, string taskId)
    {
        using var data = JsonDocument.Parse(question.Data!);

        var marker = data.RootElement.GetProperty("timeSpent");
        var field = Assert.Single(data.RootElement.GetProperty("form").GetProperty("fields").EnumerateArray().ToList());

        Assert.Equal((executionId, taskId), (marker.GetProperty("executionId").GetString(), marker.GetProperty("taskId").GetString()));
        Assert.Equal(pbiId, marker.GetProperty("pbiId").Deserialize<int?>());
        Assert.Equal(("hours", "Hours you spent", "number", true), (field.GetProperty("id").GetString(), field.GetProperty("label").GetString(), field.GetProperty("kind").GetString(), field.GetProperty("required").GetBoolean()));
    }

    private static async Task SeedPbiAsync(PowerLoomDbContext db, int id)
    {
        if (!await db.WorkItems.AnyAsync(row => row.AdoId == id))
            db.WorkItems.Add(new WorkItem { AdoId = id, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = $"Completion PBI {id}", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });

        await db.SaveChangesAsync();
    }

    private async Task SeedOpenQuestionsAsync(string executionId, int pbiId, params (string Suffix, string Data)[] questions)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        foreach (var (suffix, data) in questions)
            db.LocalItems.Add(new LocalItem { Id = ItemIdPrefix + suffix, Kind = ItemKinds.Question, PbiId = pbiId, FlowExecutionId = executionId, Vault = PowerLoomHost.Vault, Title = $"Question {suffix}", Status = ItemStatus.Open, Assignee = "human", Data = data, HeldBy = "[]" });

        await db.SaveChangesAsync();
    }

    private async Task<int> OpenQuestionCountAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().CountAsync(item => item.FlowExecutionId == executionId && item.Kind == ItemKinds.Question && item.Status == ItemStatus.Open);
    }

    private static Task SeedAgentAsync(PowerLoomDbContext db)
    {
        var definition = JsonSerializer.Serialize(new { id = Worker, label = Worker, enabled = false, handles = new[] { Work }, waitFor = Array.Empty<string>(), limits = new { timeoutMinutes = 1 } });

        return db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Worker}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    private async Task SeedLooseTaskAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = LooseTaskId, Kind = "planning", Vault = PowerLoomHost.Vault, Title = "Loose work", Body = "Do it", Status = ItemStatus.Open, Assignee = "agent:*", Data = """{"createdBy":"user","repos":[]}""", HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    private static FlowTargetInput NewTaskOn(int pbiId) => new("new-task", pbiId, null, "Do the work", "Details");

    private async Task<FlowExecutionView> RunAsync(string flowName, FlowTargetInput target)
    {
        var node = new FlowNodeInput("work", "agent", Worker, Work, "{kind} for {flow}", 1, new FlowPosition(0, 0));
        var flow = (await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, flowName, new FlowDefinitionInput([node], [])), "/api/flows").Receive<SavedFlow>())!;

        return await PostAsync<FlowExecutionView>($"/api/flows/{flow.Id}/run", new RunFlowInput(PowerLoomHost.Vault, target));
    }

    // A call waits for the PBI changes it publishes, so none spills into the next test's tracking.
    private async Task<T> PostAsync<T>(string url, object body)
    {
        T? result = default;

        await host.Host.Services.TrackActivity().Timeout(TimeSpan.FromSeconds(30)).ExecuteAndWaitAsync((Func<IMessageContext, Task>)(async _ => result = await host.Host.PostJson(body, url).Receive<T>()));

        return result!;
    }

    private async Task EndThroughRunnerAsync(string taskId)
    {
        await SetTaskStatusAsync(taskId, ItemStatus.InProgress);
        await PostAsync<JsonElement>($"/api/tasks/{taskId}/end", new { outcome = "done" });
    }

    private async Task AdvanceAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<FlowAdvancer>().AdvanceAsync(executionId, CancellationToken.None);
    }

    private async Task SetTaskStatusAsync(string taskId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    private async Task SetPbiStatusAsync(int adoId, PipelineStatus status)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.Where(row => row.AdoId == adoId).ExecuteUpdateAsync(set => set.SetProperty(row => row.PipelineStatus, status));
    }

    private async Task<PipelineStatus> PbiStatusAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();

        return (await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AsNoTracking().SingleAsync(row => row.AdoId == adoId)).PipelineStatus;
    }

    private async Task<List<string>> DoneActorsAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();
        var id = adoId.ToString();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().StatusHistories.AsNoTracking().Where(row => row.EntityKind == EntityKind.Pbi && row.EntityId == id && row.ToStatus == "done").Select(row => row.Actor).ToListAsync();
    }

    private async Task<string> ExecutionStatusAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return (await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.AsNoTracking().SingleAsync(row => row.Id == id)).Status;
    }

    private async Task<List<LocalItem>> QuestionsAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.FromSql($"select * from local_item where data->'timeSpent'->>'executionId' = {executionId}").AsNoTracking().ToListAsync();
    }
}
