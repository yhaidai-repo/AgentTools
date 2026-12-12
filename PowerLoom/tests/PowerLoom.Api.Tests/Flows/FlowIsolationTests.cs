using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Tasks.CreateTask;
using PowerLoom.Features.Tasks.CreateTask.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Flows;

// Management and Flow stay apart (item AA, user decision 2026-11-11): the tasks of a flow execution (`flow_execution_id`) stay in the
// task lists, but Management's pipeline does not handle them: the one-per-PBI check, the "Other agents' tasks" wait and the PBI's
// status ignore them. Inside an execution only its own tasks are ignored.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowIsolationTests(PowerLoomHost host) : IAsyncLifetime
{
    private const int Pbi = 55001;
    private const int Bug = 55002;
    private const string Execution = "FX-isolation-1";
    private const string OtherExecution = "FX-isolation-2";

    public Task InitializeAsync() => WithDbAsync(async db =>
    {
        db.WorkItems.Add(new WorkItem { AdoId = Pbi, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Isolation PBI", AdoState = "Committed", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.ReadyForDev, SyncedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
    });

    public Task DisposeAsync() => WithDbAsync(async db =>
    {
        await db.LocalItems.Where(item => item.PbiId == Pbi || item.PbiId == Bug).ExecuteDeleteAsync();
        await db.Bugs.Where(bug => bug.WorkItemId == Bug).ExecuteDeleteAsync();
        await db.StatusHistories.Where(row => row.EntityId == Bug.ToString()).ExecuteDeleteAsync();
        await db.WorkItems.Where(item => item.AdoId == Bug).ExecuteDeleteAsync();
        await db.StatusHistories.Where(row => row.EntityId == Pbi.ToString()).ExecuteDeleteAsync();
        await db.WorkItems.Where(item => item.AdoId == Pbi).ExecuteDeleteAsync();
    });

    // Leak 3: an open flow refinement task made Prepare silently do nothing.
    [Fact]
    public async Task An_open_flow_task_stands_in_for_neither_Prepare_nor_task_create_but_a_Management_task_does()
    {
        var flowTask = await AddTaskAsync("RT-55001-F1", ItemKinds.Refinement, "agent:flow-refiner", ItemStatus.Open, flowExecution: Execution);

        await WithDbAsync(async db =>
        {
            var prepared = await AgentTasks.EnsureAsync(db, ItemKinds.Refinement, Pbi, null, CancellationToken.None);
            var again = await AgentTasks.EnsureAsync(db, ItemKinds.Refinement, Pbi, null, CancellationToken.None);

            Assert.NotNull(prepared);
            Assert.NotEqual(flowTask, prepared);
            // The Management task is the PBI's own: now one is open, and Prepare adds none.
            Assert.Null(again);
            Assert.Equal(prepared, await AgentTasks.OpenTaskIdAsync(db, ItemKinds.Refinement, Pbi, CancellationToken.None));
        });

        await DeleteTasksAsync();
        await AddTaskAsync("RT-55001-F2", ItemKinds.Refinement, "agent:flow-refiner", ItemStatus.InProgress, flowExecution: Execution);

        using var scope = host.Host.Services.CreateScope();

        var creation = scope.ServiceProvider.GetRequiredService<TaskCreation>();
        var created = await creation.CreateAsync(new NewTask(PowerLoomHost.Vault, "refinement", "Refine the PBI", "Details", Pbi, []), CancellationToken.None);
        var second = await creation.CreateAsync(new NewTask(PowerLoomHost.Vault, "refinement", "Refine again", "Details", Pbi, []), CancellationToken.None);

        Assert.True(created.Ok);
        Assert.False(second.Ok);
        Assert.Contains(created.Value!.Id, second.Problem!.Detail);
    }

    // One open Management task per type per PBI; flow tasks neither count nor are counted. POST /api/tasks is Management's door.
    [Fact]
    public async Task A_task_created_over_the_api_is_not_held_by_an_open_flow_task_of_its_type()
    {
        await AddTaskAsync("RT-55001-F9", ItemKinds.Refinement, "agent:flow-refiner", ItemStatus.Open, flowExecution: Execution);

        var created = await host.Host.PostJson(new CreateTaskRequest(PowerLoomHost.Vault, "refinement", "Refine by hand", "Details", Pbi.ToString(), null, "human"), "/api/tasks").Receive<CreatedTask>();

        Assert.StartsWith($"RT-{Pbi}-", created!.Id);
        Assert.NotEqual("RT-55001-F9", created.Id);
    }

    // Bug batch tasks made by syncs before the isolation are left to close: they never stand in for the PBI's own refinement.
    [Fact]
    public async Task A_legacy_bug_batch_task_does_not_stand_in_for_the_PBIs_own_refinement()
    {
        var batch = new LocalItem { Id = "RT-55001-B1", Kind = ItemKinds.Refinement, PbiId = Pbi, Vault = PowerLoomHost.Vault, Title = "Refine bug(s) 1", Status = ItemStatus.Open, Assignee = "agent:*", Data = """{"blocking":false,"bugs":["1"]}""", HeldBy = "[]" };

        await WithDbAsync(async db =>
        {
            db.LocalItems.Add(batch);
            await db.SaveChangesAsync();

            var own = await AgentTasks.EnsureAsync(db, ItemKinds.Refinement, Pbi, null, CancellationToken.None);

            Assert.NotNull(own);
            Assert.NotEqual(batch.Id, own);
        });
    }

    // The bugs a legacy batch task lists follow its status until it is done (rows with `data.bugs`, left to close).
    [Fact]
    public async Task The_bugs_a_legacy_batch_task_lists_follow_its_status_while_the_parent_keeps_its_own()
    {
        await WithDbAsync(async db =>
        {
            db.WorkItems.Add(new WorkItem { AdoId = Bug, Vault = PowerLoomHost.Vault, ParentId = Pbi, Type = "Task", Title = "[BUG] listed", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.ReadyForDev, SyncedAt = DateTime.UtcNow });
            await db.SaveChangesAsync();
            db.Bugs.Add(new Bug { WorkItemId = Bug, PbiId = Pbi, ReportedBy = "sync", FoundIn = PipelineStatus.ReadyForDev, Source = BugSource.Ado });
            db.LocalItems.Add(new LocalItem { Id = "RT-55001-B2", Kind = ItemKinds.Refinement, PbiId = Pbi, Vault = PowerLoomHost.Vault, Title = "Refine bug(s) 55002", Status = ItemStatus.Open, Assignee = "agent:*", Data = $$"""{"blocking":false,"bugs":["{{Bug}}"]}""", HeldBy = "[]" });
            await db.SaveChangesAsync();
        });

        var open = await WithDbReadAsync(db => PbiStatusSync.RecalculateBugsOfBatchesAsync(db, Pbi, "test", CancellationToken.None));

        Assert.Equal([Bug], open);
        Assert.Equal((PipelineStatus.InProgress, PipelineStatus.ReadyForDev), (await StatusOfAsync(Bug), await StatusAsync()));

        await WithDbAsync(db => db.LocalItems.Where(item => item.Id == "RT-55001-B2").ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Done)));

        var done = await WithDbReadAsync(db => PbiStatusSync.RecalculateBugsOfBatchesAsync(db, Pbi, "test", CancellationToken.None));

        Assert.Equal([Bug], done);
        Assert.Equal(PipelineStatus.ReadyForDev, await StatusOfAsync(Bug));
    }

    // Leak 4: Management agents waited for flow tasks.
    [Fact]
    public async Task A_Management_task_does_not_wait_for_the_tasks_of_a_flow_execution()
    {
        await AddTaskAsync("AT-55001-F1", ItemKinds.Research, "agent:flow-researcher", ItemStatus.Open, flowExecution: Execution);
        var planning = await AddTaskAsync("DT-55001-M1", ItemKinds.Planning, "agent:*", ItemStatus.Open);

        Assert.Empty(await WaitingAsync(planning));

        var research = await AddTaskAsync("AT-55001-M2", ItemKinds.Research, "agent:researcher", ItemStatus.Open);
        var reasons = await WaitingAsync(planning);

        // A Management task of another kind still holds it, and only that one.
        Assert.Equal([$"Waiting for researcher: {research}"], reasons);
    }

    [Fact]
    public async Task A_flow_task_waits_for_work_outside_its_execution_but_not_for_its_own_executions_tasks()
    {
        var own = await AddTaskAsync("DT-55001-F1", ItemKinds.Planning, "agent:flow-planner", ItemStatus.Open, flowExecution: Execution);

        await AddTaskAsync("AT-55001-F2", ItemKinds.Research, "agent:flow-researcher", ItemStatus.Open, flowExecution: Execution);

        Assert.Empty(await WaitingAsync(own));

        var management = await AddTaskAsync("AT-55001-M1", ItemKinds.Research, "agent:researcher", ItemStatus.Open);
        var other = await AddTaskAsync("AT-55001-F3", ItemKinds.Research, "agent:flow-researcher", ItemStatus.Open, flowExecution: OtherExecution);
        var reasons = await WaitingAsync(own);

        Assert.Equal([$"Waiting for flow-researcher: {other}", $"Waiting for researcher: {management}"], reasons);
    }

    // FX-236 (2026-12-07, P43): the planning step of an execution waited for an agent's refinement follow-up that itself waited for the step.
    [Fact]
    public async Task A_flow_task_does_not_wait_for_outside_work_that_waits_for_it_but_still_waits_for_other_outside_work()
    {
        await AddTaskAsync("RT-55001-F1", ItemKinds.Refinement, "agent:flow-refiner", ItemStatus.Done, flowExecution: Execution);

        var planning = await AddTaskAsync("DT-55001-F1", ItemKinds.Planning, "agent:flow-planner", ItemStatus.Open, flowExecution: Execution);
        var followUp = await AddTaskAsync("RT-55001-M2", ItemKinds.Refinement, "agent:refiner", ItemStatus.Open, data: $$"""{"createdBy":"agent","dependsOn":["{{planning}}"]}""");

        Assert.Empty(await WaitingAsync(planning));

        await SetDataAsync(followUp, """{"createdBy":"agent"}""");

        Assert.Equal([$"Waiting for refiner: {followUp}"], await WaitingAsync(planning));
    }

    // The skip reaches through a chain: the outside task waits for another task of the execution, which waits for the asking one.
    [Fact]
    public async Task A_flow_task_does_not_wait_for_outside_work_that_waits_for_another_task_of_its_execution()
    {
        var research = await AddTaskAsync("AT-55001-F4", ItemKinds.Research, "agent:flow-researcher", ItemStatus.Open, flowExecution: Execution);
        var planning = await AddTaskAsync("DT-55001-F4", ItemKinds.Planning, "agent:flow-planner", ItemStatus.Open, flowExecution: Execution);

        await AddTaskAsync("RT-55001-M4", ItemKinds.Refinement, "agent:refiner", ItemStatus.Open, data: $$"""{"dependsOn":["{{research}}"]}""");

        Assert.Empty(await WaitingAsync(planning));
    }

    // Leak 5: the PBI's status was derived from all its tasks, flow tasks included.
    [Fact]
    public async Task A_flow_task_never_moves_the_PBI_status_but_the_same_task_in_Management_does()
    {
        await AddTaskAsync("RT-55001-F9", ItemKinds.Refinement, "agent:flow-refiner", ItemStatus.InProgress, flowExecution: Execution);

        var ignored = await RecalculateAsync();

        Assert.Null(ignored);
        Assert.Equal(PipelineStatus.ReadyForDev, await StatusAsync());

        await AddTaskAsync("RT-55001-M9", ItemKinds.Refinement, "agent:refiner", ItemStatus.InProgress);

        var moved = await RecalculateAsync();

        Assert.Equal(PipelineStatus.InProgress, moved);
        Assert.Equal(PipelineStatus.InProgress, await StatusAsync());
    }

    // The flow task stays visible: it is still a task of the PBI in the lists (the PBI page and Management's task list read local_item).
    [Fact]
    public async Task A_flow_task_stays_a_task_of_the_PBI()
    {
        var flowTask = await AddTaskAsync("RT-55001-F5", ItemKinds.Refinement, "agent:flow-refiner", ItemStatus.Open, flowExecution: Execution);

        await RecalculateAsync();

        Assert.Equal([flowTask], await WithDbReadAsync(db => db.LocalItems.AsNoTracking().Where(item => item.PbiId == Pbi).Select(item => item.Id).ToListAsync()));
    }

    private Task<List<string>> WaitingAsync(string taskId)
    {
        return WithDbReadAsync(async db =>
        {
            var task = await db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == taskId);

            return await TaskValidation.ValidateAsync(db, task, task.Assignee == "agent:*" ? "planner" : task.Assignee["agent:".Length..], [TaskValidation.OtherAgentTasks], true, CancellationToken.None);
        });
    }

    private Task<PipelineStatus?> RecalculateAsync() => WithDbReadAsync(db => PbiStatusSync.RecalculateAsync(db, Pbi, "test", CancellationToken.None));

    private Task<PipelineStatus> StatusOfAsync(int adoId) => WithDbReadAsync(db => db.WorkItems.AsNoTracking().Where(item => item.AdoId == adoId).Select(item => item.PipelineStatus).SingleAsync());

    private Task<PipelineStatus> StatusAsync() => WithDbReadAsync(db => db.WorkItems.AsNoTracking().Where(item => item.AdoId == Pbi).Select(item => item.PipelineStatus).SingleAsync());

    private Task DeleteTasksAsync() => WithDbAsync(db => db.LocalItems.Where(item => item.PbiId == Pbi).ExecuteDeleteAsync());

    private Task SetDataAsync(string taskId, string data) => WithDbAsync(db => db.LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Data, data)));

    private async Task<string> AddTaskAsync(string id, string kind, string assignee, ItemStatus status, string? flowExecution = null, string? data = null)
    {
        data ??= flowExecution is null ? "{}" : """{"flowNodeId":"n1"}""";

        await WithDbAsync(async db =>
        {
            db.LocalItems.Add(new LocalItem { Id = id, Kind = kind, PbiId = Pbi, Vault = PowerLoomHost.Vault, Title = $"Task {id}", Status = status, Assignee = assignee, FlowExecutionId = flowExecution, Data = data, HeldBy = "[]" });
            await db.SaveChangesAsync();
        });

        return id;
    }

    private async Task WithDbAsync(Func<PowerLoomDbContext, Task> action)
    {
        using var scope = host.Host.Services.CreateScope();

        await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }

    private async Task<T> WithDbReadAsync<T>(Func<PowerLoomDbContext, Task<T>> read)
    {
        using var scope = host.Host.Services.CreateScope();

        return await read(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }
}
