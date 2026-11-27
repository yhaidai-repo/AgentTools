using System.Net;
using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Features.Tasks.CloseItem.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using static PowerLoom.Api.Tests.Schedule.ForecastData;

namespace PowerLoom.Api.Tests.Schedule;

// A run that asks proposes the schedule: one open item per vault, which holds nothing and saves only when applied.
[Collection(PowerLoomCollection.Name)]
public sealed class ScheduleProposalTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Vault = "proposal-vault";
    private const string Path = $"/api/vaults/{Vault}/schedule";
    private const string ProposalsPath = $"{Path}/proposals";
    private const string Task = "AT-920001";
    private const string Stages = """[{"stage":"implement","agentHours":2,"userHours":1}]""";

    private static readonly SaveScheduleRequest Request = new([], new CalibrationRatio(null, null, false), null, "planning", null);

    private TestClock Clock => host.Host.Services.GetRequiredService<TestClock>();

    public async System.Threading.Tasks.Task InitializeAsync()
    {
        await ForgetAsync();
        await SeedAsync();
        Clock.HeldAt = new DateTimeOffset(FridayMorning);
    }

    public async System.Threading.Tasks.Task DisposeAsync()
    {
        Clock.HeldAt = null;
        await ForgetAsync();
    }

    [Fact]
    public async System.Threading.Tasks.Task A_proposal_asks_the_user_without_saving_or_holding_anything()
    {
        var proposed = await ProposeAsync(Request);

        var item = await ItemAsync(proposed.ItemId!);

        Assert.Equal((ItemKinds.Human, "human", ItemStatus.Open, Vault), (item.Kind, item.Assignee, item.Status, item.Vault));
        Assert.Equal(((int?)null, (string?)null, (string?)null), (item.PbiId, item.ParentId, item.FlowExecutionId));
        Assert.Contains($"| {Task} Plan the report | not planned | 2026-11-27 |", item.Body);
        Assert.Contains("workScheduleProposal", item.Data);
        Assert.False(proposed.Forecast.Saved);
        Assert.Equal(0, await SaveCountAsync());
    }

    [Fact]
    public async System.Threading.Tasks.Task Apply_saves_the_stored_request_and_closes_the_item()
    {
        var proposed = await ProposeAsync(Request);

        await AnswerAsync(proposed.ItemId!, "Apply");

        var saved = await host.Host.GetAsJson<SavedWorkSchedule>(Path);

        Assert.Equal(proposed.Forecast.Slots, saved!.Slots);
        Assert.Equal(ItemStatus.Done, (await ItemAsync(proposed.ItemId!)).Status);
        Assert.Equal(["planning"], await SaveActorsAsync());
    }

    [Fact]
    public async System.Threading.Tasks.Task Reject_closes_the_item_and_saves_nothing()
    {
        var proposed = await ProposeAsync(Request);

        await AnswerAsync(proposed.ItemId!, "Reject");

        Assert.Equal(ItemStatus.Done, (await ItemAsync(proposed.ItemId!)).Status);
        Assert.Equal(0, await SaveCountAsync());
    }

    [Fact]
    public async System.Threading.Tasks.Task A_newer_proposal_cancels_the_open_one()
    {
        var first = await ProposeAsync(Request);

        var second = await ProposeAsync(Request);

        Assert.Equal(ItemStatus.Cancelled, (await ItemAsync(first.ItemId!)).Status);
        Assert.Equal(ItemStatus.Open, (await ItemAsync(second.ItemId!)).Status);
    }

    [Fact]
    public async System.Threading.Tasks.Task An_apply_that_cannot_be_saved_leaves_the_proposal_open()
    {
        var locked = new SlotLock(null, Task, "implement", SlotKinds.User, new DateTimeOffset(Utc(30, 13)), new DateTimeOffset(Utc(30, 14)));
        var proposed = await ProposeAsync(Request with { Locks = [locked] });

        await FinishTaskAsync();
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(AnswerOf("Apply")).ToUrl($"/api/items/{proposed.ItemId}/close");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        Assert.Equal(ItemStatus.Open, (await ItemAsync(proposed.ItemId!)).Status);
        Assert.Equal(0, await SaveCountAsync());
    }

    [Fact]
    public async System.Threading.Tasks.Task A_schedule_that_is_saved_already_asks_nothing()
    {
        await host.Host.PutJson(Request, Path).Receive<ScheduleForecast>();

        var proposed = await ProposeAsync(Request);

        Assert.Null(proposed.ItemId);
    }

    private async System.Threading.Tasks.Task<ProposedSchedule> ProposeAsync(SaveScheduleRequest request) => (await host.Host.PostJson(request, ProposalsPath).Receive<ProposedSchedule>())!;

    private static CloseRequest AnswerOf(string button) =>
        new(null, CloseDecision.Done, null, false, Answers: new Dictionary<string, JsonElement> { ["decision"] = JsonSerializer.SerializeToElement(button) });

    private async System.Threading.Tasks.Task AnswerAsync(string itemId, string button)
    {
        await host.Host.Scenario(scenario => scenario.Post.Json(AnswerOf(button)).ToUrl($"/api/items/{itemId}/close"));
    }

    private async System.Threading.Tasks.Task<LocalItem> ItemAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async System.Threading.Tasks.Task<int> SaveCountAsync() => (await SaveActorsAsync()).Count;

    private async System.Threading.Tasks.Task<List<string>> SaveActorsAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await db.ScheduleSaves.Where(save => save.Vault == Vault).Select(save => save.Actor).ToListAsync();
    }

    private async System.Threading.Tasks.Task FinishTaskAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.LocalItems.Where(item => item.Id == Task).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Done));
    }

    private async System.Threading.Tasks.Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (!await db.Vaults.AnyAsync(vault => vault.Name == Vault))
            db.Vaults.Add(new Vault { Name = Vault, Features = "{}", CreatedAt = DateTime.UtcNow });

        db.LocalItems.Add(new LocalItem { Id = Task, Vault = Vault, Kind = "research", Status = ItemStatus.Open, Title = "Plan the report", Assignee = "agent", HeldBy = "[]" });
        db.TaskEstimates.Add(new TaskEstimate { TaskId = Task, Agent = "research", HumanHours = 1, Stages = Stages, Basis = "test" });

        await db.SaveChangesAsync();
    }

    private async System.Threading.Tasks.Task ForgetAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.ScheduleSlots.Where(slot => slot.Vault == Vault).ExecuteDeleteAsync();
        await db.ScheduleSaves.Where(save => save.Vault == Vault).ExecuteDeleteAsync();
        await db.TaskEstimates.Where(estimate => estimate.Task.Vault == Vault).ExecuteDeleteAsync();
        await db.LocalItems.Where(item => item.Vault == Vault).ExecuteDeleteAsync();
    }
}
