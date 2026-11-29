using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Flows;

// Sync triggers (item Z, stage 1): the flow's trigger. The syncs always publish their events (user decision 2026-11-11), so there is no
// per-vault choice of who handles them.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowTriggerSettingsTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Agent = "trigger-settings-agent";

    public Task InitializeAsync()
    {
        return WithDbAsync(db => db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Agent}, {JsonSerializer.Serialize(new { id = Agent, label = Agent, enabled = false, handles = new[] { "planning" } })}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition"));
    }

    public async Task DisposeAsync()
    {
        await WithDbAsync(async db =>
        {
            await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Agent}");
            await db.Flows.Where(flow => flow.Name.StartsWith("Trigger setting ")).ExecuteDeleteAsync();
        });
    }

    [Fact]
    public async Task A_flow_names_the_sync_event_that_starts_it_and_an_unknown_or_blank_one_is_not_kept()
    {
        var created = await SaveAsync(null, "Trigger setting one", FlowTriggers.PrAssigned);
        var row = await LoadFlowAsync(created.Id);

        Assert.Equal((FlowTriggers.PrAssigned, FlowTriggers.PrAssigned), (created.Trigger, row.Trigger));

        // Left out, the flow keeps its trigger and its approval (the Flow app's save doesn't know them yet); "none" or blank clears the trigger.
        var kept = await host.Host.PutJson(Input(created.Id, "Trigger setting one", null) with { Approval = "auto" }, "/api/flows").Receive<SavedFlow>();
        var left = await SaveAsync(created.Id, "Trigger setting one", null);
        var cleared = await SaveAsync(created.Id, "Trigger setting one", "none");
        var blank = await SaveAsync(created.Id, "Trigger setting one", FlowTriggers.PrNewComment);
        var blanked = await SaveAsync(created.Id, "Trigger setting one", "  ");

        Assert.Equal((FlowTriggers.PrAssigned, "auto"), (kept!.Trigger, kept.Approval));
        Assert.Equal((FlowTriggers.PrAssigned, "auto"), (left.Trigger, left.Approval));
        Assert.Equal(((string?)null, "auto", 4), (cleared.Trigger, cleared.Approval, cleared.Version));
        Assert.Equal((FlowTriggers.PrNewComment, (string?)null), (blank.Trigger, blanked.Trigger));
        Assert.Contains("Trigger \"bug.new\" isn't one of: ado.newBug, ado.newPbi, mail.new, vault.newDraft, pr.assigned, pr.newComment, schedule.", await RefusedAsync("Trigger setting two", "bug.new"));
        // ado.newTask was folded into ado.newPbi (user decision 2026-11-11).
        Assert.Contains("Trigger \"ado.newTask\" isn't one of", await RefusedAsync("Trigger setting three", "ado.newTask"));
    }

    [Fact]
    public async Task A_flow_holds_its_own_approval_ask_by_default_and_refuses_one_that_is_neither_ask_nor_auto()
    {
        var asking = await SaveAsync(null, "Trigger setting approval", null);
        var automatic = await host.Host.PutJson(Input(asking.Id, "Trigger setting approval", null) with { Approval = "auto" }, "/api/flows").Receive<SavedFlow>();
        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(Input(null, "Trigger setting approval two", null) with { Approval = "never" }).ToUrl("/api/flows");
            scenario.StatusCodeShouldBe(400);
        });

        Assert.Equal(("ask", "auto", "auto"), (asking.Approval, automatic!.Approval, (await LoadFlowAsync(asking.Id)).Approval));
        Assert.Contains("Approval \"never\" isn't \"ask\" or \"auto\".", await DetailOfAsync(refused));
    }

    [Fact]
    public async Task A_flow_keeps_a_one_line_description_that_a_save_without_one_leaves_alone_and_a_blank_one_clears()
    {
        var created = await host.Host.PutJson(Input(null, "Trigger setting description", null) with { Description = "  Plans a task  " }, "/api/flows").Receive<SavedFlow>();
        var left = await SaveAsync(created!.Id, "Trigger setting description", null);
        var blanked = await host.Host.PutJson(Input(created.Id, "Trigger setting description", null) with { Description = "  " }, "/api/flows").Receive<SavedFlow>();
        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(Input(null, "Trigger setting description two", null) with { Description = new string('x', 201) }).ToUrl("/api/flows");
            scenario.StatusCodeShouldBe(400);
        });

        Assert.Equal(("Plans a task", "Plans a task", (string?)null), (created.Description, left.Description, blanked!.Description));
        Assert.Null((await LoadFlowAsync(created.Id)).Description);
        Assert.Contains("at most 200 characters", await DetailOfAsync(refused));
    }

    [Fact]
    public void A_triggered_flow_passes_the_definition_rules_when_it_has_a_start_node()
    {
        var definition = new FlowDefinitionInput([new FlowNodeInput("start", "agent", Agent, "planning", "{kind}", 1, new FlowPosition(0, 0))], []);

        Assert.Null(FlowDefinitionRules.Check(definition, FlowTriggers.NewBug));
        Assert.Null(FlowDefinitionRules.Check(definition));
        Assert.Contains("isn't one of", FlowDefinitionRules.Check(definition, "pr.merged")!.Detail);
    }

    private async Task<SavedFlow> SaveAsync(string? id, string name, string? trigger)
    {
        var saved = await host.Host.PutJson(Input(id, name, trigger), "/api/flows").Receive<SavedFlow>();

        return saved!;
    }

    private async Task<string> RefusedAsync(string name, string trigger)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(Input(null, name, trigger)).ToUrl("/api/flows");
            scenario.StatusCodeShouldBe(400);
        });

        return await DetailOfAsync(result);
    }

    private static FlowInput Input(string? id, string name, string? trigger)
    {
        var node = new FlowNodeInput("start", "agent", Agent, "planning", "{kind}", 1, new FlowPosition(0, 0));

        return new FlowInput(id, PowerLoomHost.Vault, name, new FlowDefinitionInput([node], []), trigger);
    }

    private static async Task<string> DetailOfAsync(IScenarioResult result)
    {
        using var problem = JsonDocument.Parse(await result.ReadAsTextAsync());

        return problem.RootElement.GetProperty("detail").GetString() ?? "";
    }

    private async Task<Flow> LoadFlowAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Flows.AsNoTracking().SingleAsync(flow => flow.Id == id);
    }

    private async Task WithDbAsync(Func<PowerLoomDbContext, Task> action)
    {
        using var scope = host.Host.Services.CreateScope();

        await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }
}
