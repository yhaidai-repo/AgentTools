using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using PowerLoom.Features.Tasks.Schedules;
using PowerLoom.Features.Tasks.Schedules.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Tasks;

[Collection(PowerLoomCollection.Name)]
public sealed class SchedulesTests(PowerLoomHost host)
{
    // A schedule by task type (user decision 2026-10-14): each tick creates the task the form described, for any agent
    // that takes the type.
    [Fact]
    public async Task A_schedule_by_task_type_creates_the_described_task_for_any_agent_once_until_it_is_done()
    {
        await SeedRepoAsync("r-typed", "TypedRepo");

        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(TypedInput("research", repos: ["Nope"])).ToUrl("/api/task-schedules");
            scenario.StatusCodeShouldBe(400);
        });
        var saved = await host.Host.PutJson(TypedInput("research", repos: ["TypedRepo"]), "/api/task-schedules").Receive<SavedSchedule>();
        var first = await host.Host.PostJson(new { }, $"/api/task-schedules/{saved!.Id}/tick").Receive<TickResult>();
        var second = await host.Host.PostJson(new { }, $"/api/task-schedules/{saved.Id}/tick").Receive<TickResult>();
        var task = await LoadAsync(first!.Result.Split(' ')[0]);

        Assert.Contains("Not among the vault's enabled repositories: Nope.", await refused.ReadAsTextAsync());
        Assert.Equal(("*", "research"), (saved.AgentId, saved.TaskType));
        Assert.StartsWith("GT-", task.Id);
        Assert.Equal((ItemKinds.Research, "agent:*", "Weekly look", "Check the retries", ItemStatus.Open), (task.Kind, task.Assignee, task.Title, task.Body, task.Status));
        Assert.Contains($"\"scheduleId\": {saved.Id}", task.Data);
        Assert.DoesNotContain("doneWhen", task.Data);
        Assert.Equal($"{task.Id} still waits; no new task", second!.Result);
        Assert.Contains(await CronEntriesAsync(), entry => entry.Key == $"task-schedule:{saved.Id}" && entry.Message is CreateScheduledTask created && created.ScheduleId == saved.Id);
    }

    [Fact]
    public async Task Deliveries_of_one_occurrence_made_at_once_create_one_task()
    {
        var saved = await host.Host.PutJson(TypedInput("research"), "/api/task-schedules").Receive<SavedSchedule>();
        var occurrence = new DateTimeOffset(2026, 12, 7, 6, 0, 0, TimeSpan.Zero);

        await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => HandleAsync(new CreateScheduledTask(saved!.Id, occurrence))));

        Assert.Equal(1, await TasksOfScheduleAsync(saved!.Id));
    }

    // A tick's claim waits for whoever holds the schedule's lock, so its check of the recorded occurrence and its record are not interleaved.
    [Fact]
    public async Task A_delivery_waits_while_another_delivery_of_the_schedule_is_in_progress()
    {
        var saved = await host.Host.PutJson(TypedInput("research"), "/api/task-schedules").Receive<SavedSchedule>();

        await using var held = await HeldAdvisoryLock.TakeAsync(host, CreateScheduledTaskHandler.LockKeyOf(saved!.Id));

        var handling = HandleAsync(new CreateScheduledTask(saved.Id, new DateTimeOffset(2026, 12, 8, 6, 0, 0, TimeSpan.Zero)));

        Assert.True(await HeldAdvisoryLock.StaysWaitingAsync(handling));

        await held.ReleaseAsync();
        await handling;

        Assert.Equal(1, await TasksOfScheduleAsync(saved.Id));
    }

    [Fact]
    public async Task A_refinement_schedule_reports_the_refinement_still_open_on_its_PBI()
    {
        const int adoId = 64715;

        await SeedPbiWithOpenRefinementAsync(adoId);

        var saved = await host.Host.PutJson(TypedInput("refinement", pbi: adoId.ToString()), "/api/task-schedules").Receive<SavedSchedule>();
        var ticked = await host.Host.PostJson(new { }, $"/api/task-schedules/{saved!.Id}/tick").Receive<TickResult>();

        Assert.Equal($"no task: RT-{adoId}-001 is still open on PBI-{adoId}.", ticked!.Result);
    }

    // The vault review is a task type (user decision 2026-10-18): every tick reviews the schedule's vault.
    [Fact]
    public async Task A_vault_review_schedule_creates_a_review_of_its_vault_for_any_agent_taking_it()
    {
        var saved = await host.Host.PutJson(TypedInput("vault-review"), "/api/task-schedules").Receive<SavedSchedule>();
        var ticked = await host.Host.PostJson(new { }, $"/api/task-schedules/{saved!.Id}/tick").Receive<TickResult>();
        var task = await LoadAsync(ticked!.Result.Split(' ')[0]);

        Assert.StartsWith("VR-", task.Id);
        Assert.Equal((ItemKinds.VaultReview, "agent:*", PowerLoomHost.Vault), (task.Kind, task.Assignee, task.Vault));
        Assert.Contains($"\"scheduleId\": {saved.Id}", task.Data);

        await host.Host.Scenario(scenario =>
        {
            scenario.Delete.Url($"/api/task-schedules/{saved.Id}");
            scenario.StatusCodeShouldBeOk();
        });

        Assert.False(await ExistsAsync(saved.Id));
    }

    private static ScheduleInput TypedInput(string type, string? pbi = null, List<string>? repos = null)
    {
        return new ScheduleInput(null, "Weekly look", PowerLoomHost.Vault, "0 7 * * 1", true, type, "Check the retries", pbi, repos);
    }

    private async Task SeedPbiWithOpenRefinementAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.WorkItems.Add(new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Typed schedule PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.InProgress, SyncedAt = DateTime.UtcNow });
        db.LocalItems.Add(new LocalItem { Id = $"RT-{adoId}-001", Kind = ItemKinds.Refinement, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Refine the PBI", Status = ItemStatus.Open, Assignee = "agent:*", HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    private async Task SeedRepoAsync(string id, string name)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (await db.Repos.AnyAsync(repo => repo.Id == id))
            return;

        db.Repos.Add(new Repo { Id = id, AdoProject = "Proj", Name = name, RemoteUrl = "https://x", Vault = PowerLoomHost.Vault });
        await db.SaveChangesAsync();
    }

    private async Task HandleAsync(CreateScheduledTask message)
    {
        using var scope = host.Host.Services.CreateScope();
        var services = scope.ServiceProvider;

        await CreateScheduledTaskHandler.Handle(message, services.GetRequiredService<TaskScheduling>(), services.GetRequiredService<ScheduleFireStore>(), services.GetRequiredService<PowerLoomDbContext>(), services.GetRequiredService<ILogger<CreateScheduledTask>>(), CancellationToken.None);
    }

    private async Task<int> TasksOfScheduleAsync(int scheduleId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.FromSql($"select * from local_item where (data->>'scheduleId')::int = {scheduleId}").CountAsync();
    }

    private async Task<LocalItem> LoadAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task<bool> ExistsAsync(int scheduleId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().TaskSchedules.AnyAsync(row => row.Id == scheduleId);
    }

    private async Task<IReadOnlyList<CronEntry>> CronEntriesAsync()
    {
        var source = host.Host.Services.GetServices<ICronSource>().OfType<TaskScheduleCronSource>().Single();

        return await source.EntriesAsync(CancellationToken.None);
    }
}
