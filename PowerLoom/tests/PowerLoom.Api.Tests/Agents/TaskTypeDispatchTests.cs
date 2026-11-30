using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Pbis;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Agents;

// An agent takes the tasks pinned to it and the tasks for any agent of a type it handles, so two agents of one type
// (research and Better Research) can both take a PBI's research tasks (user decision 2026-10-13). The agent ids are this
// test's own: the tasks stay open in the shared database, and a real agent's dispatch in another test must not see them.
[Collection(PowerLoomCollection.Name)]
public sealed class TaskTypeDispatchTests(PowerLoomHost host)
{
    private const int AdoId = 63005;
    private const string AnyResearch = "AT-63005-001";
    private const string PinnedResearch = "AT-63005-002";
    private const string PinnedBetter = "AT-63005-003";
    private const string AnyDesign = "DT-63005-001";
    private const string PinnedFix = "XT-63005-001";
    private const string PinnedOpen = "XT-63005-002";
    private const string HeldForFlow = "XT-63005-003";
    private const string Classic = "type-test-research";
    private const string Better = "type-test-better-research";
    private const string FlowAgent = "type-test-flow-agent";

    [Fact]
    public async Task Each_agent_gets_its_pinned_tasks_and_the_open_ones_of_the_types_it_handles()
    {
        await SeedAsync();

        var research = await OpenTaskIdsAsync(Classic, ["research"]);
        var better = await OpenTaskIdsAsync(Better, ["research"]);
        var none = await OpenTaskIdsAsync(Better, []);

        Assert.Equal([AnyResearch, PinnedResearch], research);
        Assert.Equal([AnyResearch, PinnedBetter], better);
        Assert.Equal([PinnedBetter], none);
    }

    // The Inspector takes the type "inspection" and no other: a research task for any agent is never offered to it, whoever is free.
    [Fact]
    public async Task An_agent_with_a_type_of_its_own_is_offered_no_task_of_a_type_other_agents_handle()
    {
        await SeedAsync();

        var inspector = await OpenTaskIdsAsync("type-test-inspector", ["inspection"], explicitRun: true);

        Assert.Empty(inspector);
    }

    // The schedule and the flow engine dispatch without Explicit: a fix task changes a pull request's branch, so only a person's run
    // (Run now, agent_run) starts it.
    [Fact]
    public async Task A_fix_task_is_left_open_by_the_schedule_and_listed_for_a_persons_run()
    {
        await SeedAsync();

        var scheduled = await OpenTaskIdsAsync(Classic, ["research", "fix"]);
        var byHand = await OpenTaskIdsAsync(Classic, ["research", "fix"], explicitRun: true);

        Assert.Equal([AnyResearch, PinnedResearch], scheduled);
        Assert.Equal([AnyResearch, PinnedResearch, PinnedFix], byHand);
        Assert.False(new DispatchAgent(Classic).Explicit);
    }

    // A task created for a flow (New task → Create and run) is pinned to the flow's first agent but blocked until the flow claims it:
    // that agent never lists, counts or finds it, not even on a person's run; its open pinned task is listed.
    [Fact]
    public async Task A_task_held_blocked_for_a_flow_is_never_an_open_task_of_the_agent_it_is_pinned_to()
    {
        await SeedAsync();

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        var listed = await OpenTaskIdsAsync(FlowAgent, [ItemKinds.Research], explicitRun: true);
        var count = await OpenAgentTasks.CountAsync(db, FlowAgent, [], DateTime.MinValue, explicitRun: true, CancellationToken.None);
        var ids = await OpenAgentTasks.IdsAsync(db, FlowAgent, [], DateTime.MinValue, explicitRun: true, CancellationToken.None);
        var found = await OpenAgentTasks.FindAsync(db, FlowAgent, [], DateTime.MinValue, HeldForFlow, CancellationToken.None);

        Assert.Equal([AnyResearch, PinnedOpen], listed);
        Assert.Equal(1, count);
        Assert.Equal([PinnedOpen], ids);
        Assert.Null(found);
    }

    private async Task<List<string>> OpenTaskIdsAsync(string agentId, IReadOnlyList<string> handles, bool explicitRun = false)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var tasks = await OpenAgentTasks.ListAsync(db, agentId, handles, DateTime.MinValue, explicitRun, [], int.MaxValue, CancellationToken.None);

        return tasks.Where(task => task.PbiId == AdoId).Select(task => task.Id).Order().ToList();
    }

    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (await db.WorkItems.AnyAsync(item => item.AdoId == AdoId && item.Vault == PowerLoomHost.Vault))
            return;

        db.WorkItems.Add(new WorkItem { AdoId = AdoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Task types PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.InProgress, SyncedAt = DateTime.UtcNow });
        db.LocalItems.Add(Task(AnyResearch, ItemKinds.Research, AgentStages.AnyAgent));
        db.LocalItems.Add(Task(PinnedResearch, ItemKinds.Research, AgentStages.AssigneeOf(Classic)));
        db.LocalItems.Add(Task(PinnedBetter, ItemKinds.Research, AgentStages.AssigneeOf(Better)));
        db.LocalItems.Add(Task(AnyDesign, ItemKinds.Design, AgentStages.AnyAgent));
        db.LocalItems.Add(Task(PinnedFix, ItemKinds.Fix, AgentStages.AssigneeOf(Classic)));
        db.LocalItems.Add(Task(PinnedOpen, ItemKinds.Research, AgentStages.AssigneeOf(FlowAgent)));
        db.LocalItems.Add(HeldTask(HeldForFlow, AgentStages.AssigneeOf(FlowAgent)));

        await db.SaveChangesAsync();
    }

    private static LocalItem Task(string id, string kind, string assignee) => new() { Id = id, Kind = kind, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = id, Status = ItemStatus.Open, Assignee = assignee, HeldBy = "[]" };

    private static LocalItem HeldTask(string id, string assignee) => new() { Id = id, Kind = ItemKinds.Research, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = id, Status = ItemStatus.Blocked, Assignee = assignee, Data = """{"forFlow":"type-test-flow"}""", HeldBy = """["Waits for its flow Type test to start."]""" };
}
