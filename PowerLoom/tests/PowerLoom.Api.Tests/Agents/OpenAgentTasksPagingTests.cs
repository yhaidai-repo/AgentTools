using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Features.Agents.Dispatch.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Agents;

// The dispatch asks the database for a page of the agent's open tasks, in the order they are started, instead of
// loading every one; a held task stays open, so it must not stand between a valid task and its start. The agent ids are
// this test's own: the tasks stay open in the shared database.
[Collection(PowerLoomCollection.Name)]
public sealed class OpenAgentTasksPagingTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Agent = "paging-test-agent";
    private const string Prefix = "paging-test-";
    private const int HeldTasks = 120;
    private const int CheckedPerMessage = 100;

    public async Task InitializeAsync() => await RemoveSeededRowsAsync();

    public async Task DisposeAsync() => await RemoveSeededRowsAsync();

    [Fact]
    public async Task A_page_has_at_most_take_tasks_and_the_next_page_continues_in_the_same_order_without_repeats()
    {
        await SeedAgentAsync();
        await SeedTasksAsync(Enumerable.Range(1, 5).Select(number => Task($"{Prefix}{number}", minutesOld: 60 - number)));

        var firstPage = await ListAsync([], take: 2);
        var secondPage = await ListAsync(firstPage, take: 2);
        var lastPage = await ListAsync([.. firstPage, .. secondPage], take: 2);
        var everything = await ListAsync([], take: 100);

        Assert.Equal([$"{Prefix}1", $"{Prefix}2"], firstPage);
        Assert.Equal([$"{Prefix}3", $"{Prefix}4"], secondPage);
        Assert.Equal([$"{Prefix}5"], lastPage);
        Assert.Equal([.. firstPage, .. secondPage, .. lastPage], everything);
    }

    [Fact]
    public async Task The_open_tasks_are_counted_and_listed_by_id_without_loading_them()
    {
        await SeedAgentAsync();
        await SeedTasksAsync(Enumerable.Range(1, 3).Select(number => Task($"{Prefix}{number}", minutesOld: number)).Append(Task($"{Prefix}done", minutesOld: 1, status: ItemStatus.Done)));

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        Assert.Equal(3, await OpenAgentTasks.CountAsync(db, Agent, [], DateTime.MinValue, explicitRun: false, CancellationToken.None));
        Assert.Equal([$"{Prefix}1", $"{Prefix}2", $"{Prefix}3"], (await OpenAgentTasks.IdsAsync(db, Agent, [], DateTime.MinValue, explicitRun: false, CancellationToken.None)).Order().ToList());
    }

    [Fact]
    public async Task Dispatch_starts_a_valid_task_that_waits_behind_more_held_tasks_than_a_page_holds()
    {
        await SeedAgentAsync();
        await SeedTasksAsync(Enumerable.Range(1, HeldTasks).Select(number => Task($"{Prefix}held-{number}", minutesOld: 1000 - number, needsWeb: true)).Append(Task($"{Prefix}valid", minutesOld: 1)));

        await host.Host.InvokeMessageAndWaitAsync(new DispatchAgent(Agent));

        var valid = await LoadAsync($"{Prefix}valid");
        var held = await LoadAsync($"{Prefix}held-1");

        Assert.Equal(ItemStatus.InProgress, valid.Status);
        Assert.Equal(ItemStatus.Open, held.Status);
        Assert.Contains("Needs web access", held.HeldBy);
        Assert.Equal(HeldTasks, await CountOpenAsync());
    }

    // One message checks at most CheckedPerMessage tasks (a held task stays open, so every dispatch would check it again) and sends itself on
    // after the last one it checked, so a valid task behind any number of held ones still starts: 250 held tasks take three messages.
    [Fact]
    public async Task Dispatch_checks_at_most_a_hundred_open_tasks_per_message_and_goes_on_in_the_next_one()
    {
        await SeedAgentAsync();
        await SeedTasksAsync(Enumerable.Range(1, 2 * CheckedPerMessage + 50).Select(number => Task($"{Prefix}held-{number}", minutesOld: 1000 - number, needsWeb: true)).Append(Task($"{Prefix}valid", minutesOld: 1)));

        var session = await host.Host.InvokeMessageAndWaitAsync(new DispatchAgent(Agent));
        var followUps = session.Executed.MessagesOf<DispatchAgent>().Where(message => message.AgentId == Agent && message.Resume is not null).ToList();

        Assert.Equal(2, followUps.Count);
        Assert.Equal($"{Prefix}held-{CheckedPerMessage}", followUps.First().Resume!.After.Id);
        Assert.Contains("Needs web access", (await LoadAsync($"{Prefix}held-{2 * CheckedPerMessage + 50}")).HeldBy);
        Assert.Equal(ItemStatus.InProgress, (await LoadAsync($"{Prefix}valid")).Status);
    }

    // The key of a page's last task, handed on, gives the page after it: walking by keys lists the same tasks in the same order as the
    // ids already seen do, whatever the order's parts (a person's start, priority, sprint, backlog, age).
    [Fact]
    public async Task Pages_walked_by_the_key_of_the_last_task_list_every_task_once_in_dispatch_order()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([Task($"{Prefix}none-old", minutesOld: 500), Task($"{Prefix}low", minutesOld: 400, priority: 5), Task($"{Prefix}high-new", minutesOld: 100, priority: 1), Task($"{Prefix}high-old", minutesOld: 200, priority: 1), Task($"{Prefix}none-new", minutesOld: 50), Task($"{Prefix}user-none", minutesOld: 300, createdBy: "user"), Task($"{Prefix}user-prio", minutesOld: 10, createdBy: "user", priority: 3)]);

        var everything = await ListAsync([], take: 100);
        var walked = new List<string>();
        OpenTaskKey? last = null;

        for (var pageNumber = 0; pageNumber < everything.Count; pageNumber++)
        {
            using var scope = host.Host.Services.CreateScope();
            var page = await OpenAgentTasks.PageAfterAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), Agent, [], DateTime.MinValue, explicitRun: false, last, take: 2, CancellationToken.None);

            walked.AddRange(page.Tasks.Select(task => task.Id));
            last = page.Last ?? last;
        }

        Assert.Equal(everything, walked);
    }

    // A task a person starts by hand is part of the paged query's filter: it takes no place in a page of the schedule's dispatch (it
    // would be the oldest one here), is never dispatched or held by it, and is listed for a person's run.
    [Fact]
    public async Task A_fix_task_takes_no_place_in_a_scheduled_page_and_is_never_dispatched_by_it()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([Task($"{Prefix}fix", minutesOld: 500, kind: ItemKinds.Fix), Task($"{Prefix}1", minutesOld: 20), Task($"{Prefix}2", minutesOld: 10)]);

        var scheduledPage = await ListAsync([], take: 1);
        var personsPage = await ListAsync([], take: 1, explicitRun: true);

        await host.Host.InvokeMessageAndWaitAsync(new DispatchAgent(Agent));

        var fix = await LoadAsync($"{Prefix}fix");

        Assert.Equal([$"{Prefix}1"], scheduledPage);
        Assert.Equal([$"{Prefix}fix"], personsPage);
        Assert.Equal((ItemStatus.Open, "[]"), (fix.Status, fix.HeldBy));
        Assert.Equal(ItemStatus.InProgress, (await LoadAsync($"{Prefix}1")).Status);
    }

    // A free runner slot goes to a task a person started (Create and run, a flow run started by hand) before the schedule's older ones; the order is
    // part of the query, so it holds across pages too.
    [Fact]
    public async Task Tasks_a_person_started_come_before_older_ones_the_schedule_made_and_the_order_holds_across_pages()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([Task($"{Prefix}old", minutesOld: 500), Task($"{Prefix}flow", minutesOld: 400, createdBy: "flow"), Task($"{Prefix}schedule", minutesOld: 300, createdBy: "schedule"), Task($"{Prefix}agent", minutesOld: 200, createdBy: "agent"), Task($"{Prefix}legacy-schedule", minutesOld: 100, createdBy: "user", scheduleId: 7), Task($"{Prefix}user-1", minutesOld: 20, createdBy: "user"), Task($"{Prefix}user-2", minutesOld: 10, createdBy: "user")]);

        var firstPage = await ListAsync([], take: 2);
        var secondPage = await ListAsync(firstPage, take: 2);

        Assert.Equal([$"{Prefix}user-1", $"{Prefix}user-2"], firstPage);
        Assert.Equal([$"{Prefix}old", $"{Prefix}flow"], secondPage);
        Assert.Equal([$"{Prefix}schedule", $"{Prefix}agent", $"{Prefix}legacy-schedule"], await ListAsync([.. firstPage, .. secondPage], take: 10));
    }

    [Fact]
    public async Task A_task_with_its_own_priority_starts_before_those_without_one_and_a_person_started_task_still_first()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([Task($"{Prefix}none-old", minutesOld: 500), Task($"{Prefix}low", minutesOld: 400, priority: 5), Task($"{Prefix}high-new", minutesOld: 100, priority: 1), Task($"{Prefix}high-old", minutesOld: 200, priority: 1), Task($"{Prefix}none-new", minutesOld: 50), Task($"{Prefix}user-none", minutesOld: 300, createdBy: "user"), Task($"{Prefix}user-prio", minutesOld: 10, createdBy: "user", priority: 3)]);

        var firstPage = await ListAsync([], take: 3);

        Assert.Equal([$"{Prefix}user-prio", $"{Prefix}user-none", $"{Prefix}high-old"], firstPage);
        Assert.Equal([$"{Prefix}high-new", $"{Prefix}low", $"{Prefix}none-old", $"{Prefix}none-new"], await ListAsync(firstPage, take: 10));
    }

    // Start on a fix task (a person's start of one named task) runs it and nothing else of the agent: the research tasks stay open though
    // they are older and valid. A task the agent doesn't take (done, or someone else's) starts nothing.
    [Fact]
    public async Task Starting_one_task_runs_only_that_task_and_none_the_agent_does_not_take()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([Task($"{Prefix}fix", minutesOld: 5, kind: ItemKinds.Fix), Task($"{Prefix}1", minutesOld: 500), Task($"{Prefix}2", minutesOld: 400), Task($"{Prefix}done", minutesOld: 1, status: ItemStatus.Done)]);

        await host.Host.InvokeMessageAndWaitAsync(new DispatchAgent(Agent, Explicit: true, TaskId: $"{Prefix}done"));
        await host.Host.InvokeMessageAndWaitAsync(new DispatchAgent(Agent, Explicit: true, TaskId: $"{Prefix}missing"));

        Assert.Equal(3, await CountOpenAsync());

        await host.Host.InvokeMessageAndWaitAsync(new DispatchAgent(Agent, TaskId: $"{Prefix}fix"));

        Assert.Equal(ItemStatus.InProgress, (await LoadAsync($"{Prefix}fix")).Status);
        Assert.Equal(ItemStatus.Open, (await LoadAsync($"{Prefix}1")).Status);
        Assert.Equal(ItemStatus.Open, (await LoadAsync($"{Prefix}2")).Status);
    }

    [Fact]
    public async Task The_one_task_a_person_starts_is_found_only_while_it_is_open_and_the_agents_to_take()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([Task($"{Prefix}fix", minutesOld: 5, kind: ItemKinds.Fix), Task($"{Prefix}done", minutesOld: 1, status: ItemStatus.Done)]);

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        Assert.Equal($"{Prefix}fix", (await OpenAgentTasks.FindAsync(db, Agent, [], DateTime.MinValue, $"{Prefix}fix", CancellationToken.None))?.Id);
        Assert.Null(await OpenAgentTasks.FindAsync(db, Agent, [], DateTime.MinValue, $"{Prefix}done", CancellationToken.None));
        Assert.Null(await OpenAgentTasks.FindAsync(db, "another-agent", [], DateTime.MinValue, $"{Prefix}fix", CancellationToken.None));
    }

    private async Task<List<string>> ListAsync(IReadOnlyCollection<string> except, int take, bool explicitRun = false)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var tasks = await OpenAgentTasks.ListAsync(db, Agent, [], DateTime.MinValue, explicitRun, except, take, CancellationToken.None);

        return tasks.Select(task => task.Id).ToList();
    }

    private static LocalItem Task(string id, int minutesOld, bool needsWeb = false, ItemStatus status = ItemStatus.Open, string kind = ItemKinds.Research, string? createdBy = null, int? scheduleId = null, short? priority = null) => new()
    {
        Id = id,
        Priority = priority,
        Kind = kind,
        Vault = PowerLoomHost.Vault,
        Title = id,
        Status = status,
        Assignee = $"agent:{Agent}",
        HeldBy = "[]",
        Data = needsWeb ? """{"needsWeb":true}""" : createdBy is null ? null : $$"""{"createdBy":"{{createdBy}}"{{(scheduleId is null ? "" : $",\"scheduleId\":{scheduleId}")}}}""",
        CreatedAt = DateTime.UtcNow.AddMinutes(-minutesOld),
        UpdatedAt = DateTime.UtcNow.AddMinutes(-minutesOld),
    };

    private async Task SeedAgentAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definition = $$$"""{"id":"{{{Agent}}}","label":"{{{Agent}}}","enabled":true,"waitFor":[],"model":{"provider":"anthropic","model":"m"}}""";

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Agent}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    private async Task SeedTasksAsync(IEnumerable<LocalItem> tasks)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.AddRange(tasks);
        await db.SaveChangesAsync();
    }

    private async Task<LocalItem> LoadAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task<int> CountOpenAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.CountAsync(item => item.Assignee == $"agent:{Agent}" && item.Status == ItemStatus.Open);
    }

    private async Task RemoveSeededRowsAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"DELETE FROM powerloom.agentrunsaga_saga WHERE id LIKE {Prefix + "%"}");
        await db.LocalItems.Where(item => item.Id.StartsWith(Prefix)).ExecuteDeleteAsync();
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Agent}");
    }
}
