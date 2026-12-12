using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using System.Text.Json;

namespace PowerLoom.Api.Tests.Flows;

// PowerLoom Flow phase 1: the flow aggregate without the engine (the design note powerloom-flow-design, 2026-11-03).
[Collection(PowerLoomCollection.Name)]
public sealed class FlowsTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Planner = "flow-planner";
    private const string Builder = "flow-builder";
    private const int AdoId = 70311;
    private const string TaskId = "FT-70311-001";

    private static readonly string[] EdgeSettings = ["maxCalls", "mode", "approval"];

    private readonly FlowTestAdo _ado = new();

    public Task InitializeAsync() => SeedAsync();

    // The seeded agents would show up in every other test's list of handled task types.
    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await FlowTestExecutions.CancelActiveAsync(db);
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id IN ({Planner}, {Builder})");
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task A_flow_is_saved_with_its_definition_and_every_change_bumps_its_version()
    {
        var created = await host.Host.PutJson(Input(null, "Plan then build"), "/api/flows").Receive<SavedFlow>();
        var changed = await host.Host.PutJson(Input(created!.Id, "Plan then build again", TwoSteps(optionalReview: true)), "/api/flows").Receive<SavedFlow>();
        var row = await LoadFlowAsync(created.Id);

        Assert.StartsWith("FL-", created.Id);
        Assert.Equal((PowerLoomHost.Vault, "Plan then build", 1), (created.Vault, created.Name, created.Version));
        Assert.Equal(["plan", "build"], created.Definition.Nodes.Select(node => node.Id));
        Assert.Equal((created.Id, "Plan then build again", 2), (changed!.Id, changed.Name, changed.Version));
        Assert.Equal(["required", "optional"], changed.Definition.Edges.Select(edge => edge.Kind));
        Assert.Equal(2, row.Version);
        // Stored as the TypeScript schema reads it: camelCase, without null fields (jsonb spaces its pairs).
        Assert.Contains("\"type\": \"agent\"", row.Definition);
        Assert.DoesNotContain("\"agent\": null", row.Definition);

        await host.Host.Scenario(scenario =>
        {
            scenario.Delete.Url($"/api/flows/{created.Id}?vault={PowerLoomHost.Vault}");
            scenario.StatusCodeShouldBeOk();
        });

        Assert.False(await FlowExistsAsync(created.Id));
    }

    [Fact]
    public async Task A_save_that_loses_a_race_for_the_name_is_refused_as_a_conflict()
    {
        const string name = "Raced flow name";
        using var scope = host.Host.Services.CreateScope();

        scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().ChangeTracker.Tracked += (_, tracked) => InsertRivalWhenFlowIsAdded(tracked, name);

        var saved = await scope.ServiceProvider.GetRequiredService<FlowCatalogue>().SaveAsync(Input(null, name), CancellationToken.None);

        Assert.False(saved.Ok);
        Assert.Equal(409, saved.Problem!.Status);
        Assert.Contains($"already has a flow named \"{name}\"", saved.Problem.Detail);

        await WithDbAsync(db => db.Flows.Where(flow => flow.Name == name).ExecuteDeleteAsync());
    }

    private void InsertRivalWhenFlowIsAdded(EntityTrackedEventArgs tracked, string name)
    {
        if (tracked.Entry is not { State: EntityState.Added, Entity: Flow })
            return;

        using var rivalScope = host.Host.Services.CreateScope();
        var rival = rivalScope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        rival.Flows.Add(new Flow { Id = $"FL-rival-{Guid.NewGuid():N}"[..20], Vault = PowerLoomHost.Vault, Name = name, Version = 1, Definition = """{"nodes":[],"edges":[]}""", Approval = "ask" });
        rival.SaveChanges();
    }

    // The delete's own transaction holds the flow's row before it looks for a running execution, so one that starts meanwhile is seen.
    [Fact]
    public async Task A_flow_whose_execution_starts_while_it_is_being_deleted_is_not_deleted()
    {
        var flow = await host.Host.PutJson(Input(null, "Deleted while running"), "/api/flows").Receive<SavedFlow>();

        using var holderScope = host.Host.Services.CreateScope();
        var holder = holderScope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await using var transaction = await holder.Database.BeginTransactionAsync();

        await holder.Database.ExecuteSqlAsync($"select 1 from flow where id = {flow!.Id} for update");

        var deleting = host.Host.Scenario(scenario =>
        {
            scenario.Delete.Url($"/api/flows/{flow.Id}?vault={PowerLoomHost.Vault}");
            scenario.IgnoreStatusCode();
        });

        Assert.True(await HeldAdvisoryLock.StaysWaitingAsync(deleting));

        await holder.Database.ExecuteSqlAsync($"insert into flow_execution (id, flow_id, flow_version, definition, vault, target_kind, target_pbi_id, status) values ('FX-DEL-RACE', {flow.Id}, 1, '{{\"nodes\": [], \"edges\": []}}'::jsonb, {PowerLoomHost.Vault}, 'task', 70398, 'running')");
        await transaction.CommitAsync();

        var result = await deleting;

        Assert.Equal(409, result.Context.Response.StatusCode);
        Assert.True(await FlowExistsAsync(flow.Id));
        Assert.True(await ExecutionExistsAsync("FX-DEL-RACE"));

        await WithDbAsync(db => db.FlowExecutions.Where(execution => execution.Id == "FX-DEL-RACE").ExecuteDeleteAsync());
        await DeleteAsync(flow.Id);
    }

    [Fact]
    public async Task Moving_a_flow_keeps_its_version_definition_and_saved_time()
    {
        var created = await host.Host.PutJson(Input(null, "Move me"), "/api/flows").Receive<SavedFlow>();
        var before = await LoadFlowAsync(created!.Id);

        var moved = await host.Host.PutJson(new MoveFlowInput(PowerLoomHost.Vault, new FlowPosition(120.5, 480)), $"/api/flows/{created.Id}/position").Receive<MovedFlow>();
        var after = await LoadFlowAsync(created.Id);

        Assert.Null(before.Position);
        Assert.Equal((created.Id, 1, new FlowPosition(120.5, 480)), (moved!.Id, moved.Version, moved.Position));
        Assert.Equal((1, before.Definition, before.UpdatedAt), (after.Version, after.Definition, after.UpdatedAt));
        Assert.Equal("""{"x": 120.5, "y": 480}""", after.Position);
        Assert.Contains("doesn't exist", await RefusedAsync(new MoveFlowInput(PowerLoomHost.Vault, new FlowPosition(0, 0)), "/api/flows/FL-nope/position", 404, put: true));

        await DeleteAsync(created.Id);
    }

    [Fact]
    public async Task Moving_deleting_or_cancelling_by_an_id_of_another_vault_is_refused_and_changes_nothing()
    {
        var created = await host.Host.PutJson(Input(null, "Other vault"), "/api/flows").Receive<SavedFlow>();
        var execution = await host.Host.PostJson(new RunFlowInput(PowerLoomHost.Vault, NewTaskOn(AdoId)), $"/api/flows/{created!.Id}/run").Receive<FlowExecutionView>();
        const string otherVault = "not-this-vault";

        Assert.Contains("doesn't exist", await RefusedAsync(new { vault = otherVault, position = new { x = 1, y = 2 } }, $"/api/flows/{created.Id}/position", 404, put: true));
        Assert.Contains("doesn't exist", await RefusedDeleteAsync(created.Id, 404, otherVault));
        Assert.Contains("doesn't exist", await RefusedAsync(new { vault = otherVault }, $"/api/flow-executions/{execution!.Id}/cancel", 404));

        var flow = await LoadFlowAsync(created.Id);
        var running = await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();

        Assert.Null(flow.Position);
        Assert.Equal("cancelled", running!.Status);

        await DeleteAsync(created.Id);
    }

    // The flow's approval mode and a node's own (PowerLoom Flow, I2): "ask" or "auto", ask when left out.
    [Fact]
    public async Task A_definition_keeps_its_approval_modes_and_refuses_an_unknown_one()
    {
        var modes = TwoSteps() with { Approval = "auto", Nodes = [Agent("plan", Planner, "planning"), Agent("build", Builder, "implementation") with { Approval = "ask" }] };
        var unknownFlowMode = TwoSteps() with { Approval = "never" };
        var unknownNodeMode = TwoSteps() with { Nodes = [Agent("plan", Planner, "planning"), Agent("build", Builder, "implementation") with { Approval = "sometimes" }] };

        var saved = await host.Host.PutJson(Input(null, "Approval modes", modes), "/api/flows").Receive<SavedFlow>();
        var left = await host.Host.PutJson(Input(null, "Approval left out"), "/api/flows").Receive<SavedFlow>();
        var row = await LoadFlowAsync(saved!.Id);

        Assert.Equal(("auto", (string?)null, "ask"), (saved.Definition.Approval, saved.Definition.Nodes[0].Approval, saved.Definition.Nodes[1].Approval));
        Assert.Null(left!.Definition.Approval);
        Assert.Contains("\"approval\": \"auto\"", row.Definition);
        Assert.Contains("Approval \"never\" isn't \"ask\" or \"auto\".", await RefusedAsync(Input(null, "Never", unknownFlowMode), 400));
        Assert.Contains("Node \"build\": approval \"sometimes\" isn't \"ask\" or \"auto\".", await RefusedAsync(Input(null, "Sometimes", unknownNodeMode), 400));

        await DeleteAsync(saved.Id);
        await DeleteAsync(left.Id);
    }

    [Fact]
    public async Task A_trigger_node_and_a_flow_without_agent_nodes_are_refused()
    {
        var triggerNode = TwoSteps() with { Nodes = [Agent("plan", Planner, "planning"), Agent("build", Builder, "implementation"), new FlowNodeInput("trigger", "trigger", null, null, null, null, new FlowPosition(40, 160))] };
        var noAgents = new FlowDefinitionInput([], []);

        Assert.Contains("Node \"trigger\": type \"trigger\" isn't \"agent\"", await RefusedAsync(Input(null, "Trigger node", triggerNode), 400));
        Assert.Contains("A flow needs at least one agent node", await RefusedAsync(Input(null, "No agents", noAgents), 400));
    }

    [Fact]
    public async Task A_definition_is_refused_for_a_dangling_edge_a_required_cycle_a_kind_the_agent_does_not_handle_and_an_unknown_agent()
    {
        var dangling = TwoSteps() with { Edges = [Edge("e2", "plan", "nowhere")] };
        var cycle = TwoSteps() with { Edges = [Edge("e2", "plan", "build"), Edge("e3", "build", "plan")] };
        var optionalCycle = TwoSteps() with { Edges = [Edge("e2", "plan", "build"), Edge("e3", "build", "plan", "optional")] };
        var wrongKind = TwoSteps() with { Nodes = [Agent("plan", Planner, "planning"), Agent("build", Builder, "planning")] };
        var unknownAgent = TwoSteps() with { Nodes = [Agent("plan", Planner, "planning"), Agent("build", "nobody", "implementation")] };
        var review = Agent("review", Builder, "review");
        var requiredAfterOptionalOnly = TwoSteps() with { Nodes = [Agent("plan", Planner, "planning"), Agent("build", Builder, "implementation"), review], Edges = [Edge("e2", "plan", "build", "optional"), Edge("e3", "build", "review")] };

        Assert.Contains("goes from \"plan\" to \"nowhere\", but there is no such node", await RefusedAsync(Input(null, "Dangling", dangling), 400));
        Assert.Contains("Required edges form a cycle through", await RefusedAsync(Input(null, "Cycle", cycle), 400));
        Assert.Contains("agent \"flow-builder\" doesn't handle \"planning\" (it handles: implementation, review)", await RefusedAsync(Input(null, "Wrong kind", wrongKind), 400));
        Assert.Contains("agent \"nobody\" is not configured", await RefusedAsync(Input(null, "Unknown agent", unknownAgent), 400));
        Assert.Contains("Edge \"e3\": \"review\" can't wait for \"build\", which only optional edges lead into", await RefusedAsync(Input(null, "Required after optional", requiredAfterOptionalOnly), 400));
        Assert.Contains("isn't a vault", await RefusedAsync(Input(null, "No vault", TwoSteps()) with { Vault = "no-such-vault" }, 404));

        var allowed = await host.Host.PutJson(Input(null, "Optional loop", optionalCycle), "/api/flows").Receive<SavedFlow>();
        var sameName = await RefusedAsync(Input(null, "Optional loop", TwoSteps()), 409);

        Assert.Contains("already has a flow named \"Optional loop\"", sameName);
        await DeleteAsync(allowed!.Id);
    }

    [Fact]
    public async Task A_run_needs_a_target_of_the_vault_and_records_an_execution_the_user_can_cancel()
    {
        var flow = await host.Host.PutJson(Input(null, "Run me"), "/api/flows").Receive<SavedFlow>();

        Assert.Contains("A flow runs a task, never a PBI", await RefusedAsync(new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("pbi", AdoId, null)), $"/api/flows/{flow!.Id}/run", 400));
        Assert.Contains("PBI 1 isn't in vault test-vault", await RefusedAsync(new RunFlowInput(PowerLoomHost.Vault, NewTaskOn(1)), $"/api/flows/{flow.Id}/run", 404));
        Assert.Contains("Task NOPE-1 isn't in vault test-vault", await RefusedAsync(new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("task", null, "NOPE-1")), $"/api/flows/{flow.Id}/run", 404));
        Assert.Contains("Target kind \"pr\" isn't", await RefusedAsync(new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("pr", null, null)), $"/api/flows/{flow.Id}/run", 400));
        Assert.Contains("isn't in vault other-vault", await RefusedAsync(new RunFlowInput("other-vault", NewTaskOn(AdoId)), $"/api/flows/{flow.Id}/run", 404));

        var forPbi = await host.Host.PostJson(new RunFlowInput(PowerLoomHost.Vault, NewTaskOn(AdoId)), $"/api/flows/{flow.Id}/run").Receive<FlowExecutionView>();

        Assert.StartsWith("FX-", forPbi!.Id);
        Assert.Equal((flow.Id, 1, PowerLoomHost.Vault, "task", (int?)AdoId, "running"), (forPbi.FlowId, forPbi.FlowVersion, forPbi.Vault, forPbi.TargetKind, forPbi.PbiId, forPbi.Status));
        Assert.NotNull(forPbi.ItemId);
        Assert.Null(forPbi.FinishedAt);

        // A running execution keeps its flow; a change of the flow doesn't reach it (the snapshot stays at version 1).
        Assert.Contains("has a running execution", await RefusedDeleteAsync(flow.Id, 409));
        await host.Host.PutJson(Input(flow.Id, "Run me v2"), "/api/flows").Receive<SavedFlow>();

        var cancelled = await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{forPbi.Id}/cancel").Receive<FlowExecutionView>();

        Assert.Equal(("cancelled", 1), (cancelled!.Status, cancelled.FlowVersion));
        Assert.NotNull(cancelled.FinishedAt);
        Assert.Contains($"Execution {forPbi.Id} is already cancelled", await RefusedAsync(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{forPbi.Id}/cancel", 409));
        Assert.Contains("doesn't exist", await RefusedAsync(new { vault = PowerLoomHost.Vault }, "/api/flow-executions/FX-nope/cancel", 404));

        // The task is on the same PBI, so it runs once the PBI's execution has ended.
        var forTask = await host.Host.PostJson(new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("task", null, TaskId)), $"/api/flows/{flow.Id}/run").Receive<FlowExecutionView>();

        Assert.Equal(("task", (int?)AdoId, TaskId), (forTask!.TargetKind, forTask.PbiId, forTask.ItemId));
        Assert.Equal(["plan", "build"], forTask.Definition.Nodes.Select(node => node.Id));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{forTask.Id}/cancel").Receive<FlowExecutionView>();
        await DeleteAsync(flow.Id);

        Assert.False(await ExecutionExistsAsync(forPbi.Id));
    }

    [Fact]
    public async Task A_PBI_is_never_a_target_and_a_task_on_a_PBI_runs_whatever_Azure_DevOps_is_set_to()
    {
        var flow = await host.Host.PutJson(Input(null, "No ADO needed"), "/api/flows").Receive<SavedFlow>();
        var url = $"/api/flows/{flow!.Id}/run";
        var incomplete = new { enabled = true, orgUrl = "https://dev.azure.com/test", project = "Test", team = "", user = "user@test.io", pat = "pat" };
        var disabled = new { enabled = false, orgUrl = "https://dev.azure.com/test", project = "Test", team = "Team", user = "user@test.io", pat = "pat" };

        Assert.Contains("A flow runs a task, never a PBI", await RefusedAsync(new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("pbi", AdoId, null)), url, 400));

        await WithDbAsync(db => _ado.SaveAsync(db, incomplete));
        var withIncompleteAdo = await host.Host.PostJson(new RunFlowInput(PowerLoomHost.Vault, NewTaskOn(AdoId)), url).Receive<FlowExecutionView>();

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{withIncompleteAdo!.Id}/cancel").Receive<FlowExecutionView>();
        await WithDbAsync(db => _ado.SaveAsync(db, disabled));
        var withAdoOff = await host.Host.PostJson(new RunFlowInput(PowerLoomHost.Vault, NewTaskOn(AdoId, "Plan it again")), url).Receive<FlowExecutionView>();

        Assert.Equal([("task", (int?)AdoId), ("task", (int?)AdoId)], new[] { withIncompleteAdo!, withAdoOff! }.Select(execution => (execution.TargetKind, execution.PbiId)));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{withAdoOff!.Id}/cancel").Receive<FlowExecutionView>();
        await DeleteAsync(flow.Id);
    }

    // Stage 3b: the edges of an orchestrated flow are what its one entry node (the Coordinator) may call, so a definition without an
    // entry, with two, or with an edge into the entry is refused; the entry's agent must still handle its node's kind.
    [Fact]
    public async Task An_orchestrated_flow_is_refused_without_an_entry_with_two_entries_or_with_an_edge_into_its_entry()
    {
        var noEntry = Orchestrated([Agent("plan", Planner, "planning"), Agent("build", Builder, "implementation")], [Edge("e2", "plan", "build", "optional")]);
        var twoEntries = Orchestrated([Entry(Agent("plan", Planner, "planning")), Entry(Agent("build", Builder, "implementation"))], []);
        var intoEntry = Orchestrated([Entry(Agent("plan", Planner, "planning")), Agent("build", Builder, "implementation")], [Edge("e2", "build", "plan", "optional")]);
        var unhandled = Orchestrated([Entry(Agent("plan", Planner, "implementation"))], []);

        Assert.Contains("An orchestrated flow needs an entry node (its Coordinator)", await RefusedAsync(Input(null, "No entry", noEntry), 400));
        Assert.Contains("exactly one entry node, but 2 are marked: \"plan\", \"build\"", await RefusedAsync(Input(null, "Two entries", twoEntries), 400));
        Assert.Contains("Edge \"e2\" leads into the entry node \"plan\"", await RefusedAsync(Input(null, "Into the entry", intoEntry), 400));
        Assert.Contains("agent \"flow-planner\" doesn't handle \"implementation\" (it handles: planning)", await RefusedAsync(Input(null, "Unhandled entry", unhandled), 400));
    }

    // The answer and the row keep the kind and the entry, which may sit after a node nothing connects to; a flow saved without a kind is
    // stored as before, with neither.
    [Fact]
    public async Task An_orchestrated_flow_keeps_its_kind_and_entry_and_a_flow_saved_without_a_kind_stores_neither()
    {
        var coordinate = Orchestrated([Agent("scout", Builder, "review"), Entry(Agent("coordinate", Planner, "planning"))], []);
        var saved = await host.Host.PutJson(Input(null, "Coordinate", coordinate), "/api/flows").Receive<SavedFlow>();
        var plain = await host.Host.PutJson(Input(null, "Plan then build, no kind"), "/api/flows").Receive<SavedFlow>();
        using var row = JsonDocument.Parse((await LoadFlowAsync(saved!.Id)).Definition);
        using var plainRow = JsonDocument.Parse((await LoadFlowAsync(plain!.Id)).Definition);
        var nodes = row.RootElement.GetProperty("nodes");

        Assert.Equal((FlowKinds.Orchestrated, 1), (saved.Definition.Kind, saved.Version));
        Assert.Equal(new bool?[] { null, true }, saved.Definition.Nodes.Select(node => node.Entry));
        Assert.Equal(FlowKinds.Orchestrated, row.RootElement.GetProperty("kind").GetString());
        Assert.Equal((false, true), (nodes[0].TryGetProperty("entry", out _), nodes[1].GetProperty("entry").GetBoolean()));
        Assert.Null(plain.Definition.Kind);
        Assert.False(plainRow.RootElement.TryGetProperty("kind", out _));
        Assert.All(plainRow.RootElement.GetProperty("nodes").EnumerateArray(), node => Assert.False(node.TryGetProperty("entry", out _)));

        await DeleteAsync(saved.Id);
        await DeleteAsync(plain.Id);
    }

    // A flow saved without a kind and one saved as fixed keep the fixed rules, their loops and their version steps, and their rows hold
    // no node or edge field the save was not given.
    [Fact]
    public async Task A_flow_saved_without_a_kind_and_one_saved_as_fixed_keep_their_rules_loops_and_versions()
    {
        var omitted = await host.Host.PutJson(Input(null, "Fixed by default"), "/api/flows").Receive<SavedFlow>();
        var explicitFixed = await host.Host.PutJson(Input(null, "Fixed by name", AsFixed(TwoSteps())), "/api/flows").Receive<SavedFlow>();
        var omittedAgain = await host.Host.PutJson(Input(omitted!.Id, "Fixed by default", TwoSteps(optionalReview: true)), "/api/flows").Receive<SavedFlow>();
        var explicitAgain = await host.Host.PutJson(Input(explicitFixed!.Id, "Fixed by name", AsFixed(TwoSteps(optionalReview: true))), "/api/flows").Receive<SavedFlow>();
        var cycle = AsFixed(TwoSteps() with { Edges = [Edge("e2", "plan", "build"), Edge("e3", "build", "plan")] });
        using var omittedRow = JsonDocument.Parse((await LoadFlowAsync(omitted.Id)).Definition);
        using var explicitRow = JsonDocument.Parse((await LoadFlowAsync(explicitFixed.Id)).Definition);

        Assert.Equal((1, 2, 1, 2), (omitted.Version, omittedAgain!.Version, explicitFixed.Version, explicitAgain!.Version));
        Assert.Equal(((string?)null, FlowKinds.Fixed), (omittedAgain.Definition.Kind, explicitAgain.Definition.Kind));
        Assert.False(omittedRow.RootElement.TryGetProperty("kind", out _));
        Assert.Equal(FlowKinds.Fixed, explicitRow.RootElement.GetProperty("kind").GetString());
        Assert.All(new[] { omittedRow, explicitRow }, row => Assert.Equal("e3", row.RootElement.GetProperty("loops")[0].GetProperty("closingEdge").GetString()));
        Assert.All(new[] { omittedRow, explicitRow }, row => Assert.Empty(NewFieldsOf(row.RootElement)));
        Assert.Contains("Required edges form a cycle through", await RefusedAsync(Input(null, "Fixed cycle", cycle), 400));

        await DeleteAsync(omitted.Id);
        await DeleteAsync(explicitFixed.Id);
    }

    // Saving a fixed flow again as orchestrated, its entry after the workers on the canvas, is the next version: the row keeps the call
    // settings an edge was sent with and writes none into the others, keeps none of the fixed loops, and an execution started before keeps its
    // snapshot as it was.
    [Fact]
    public async Task Saving_a_fixed_flow_as_orchestrated_keeps_the_settings_given_drops_its_loops_and_leaves_a_running_snapshot_alone()
    {
        var looped = await host.Host.PutJson(Input(null, "Looped then orchestrated", TwoSteps(optionalReview: true)), "/api/flows").Receive<SavedFlow>();
        var running = await host.Host.PostJson(new RunFlowInput(PowerLoomHost.Vault, NewTaskOn(AdoId, "Plan before the switch")), $"/api/flows/{looped!.Id}/run").Receive<FlowExecutionView>();
        var orchestrated = Orchestrated(
            [Agent("build", Builder, "implementation"), Agent("review", Builder, "review"), Entry(Agent("plan", Planner, "planning"))],
            [Edge("e2", "plan", "build", "optional") with { MaxCalls = 3, Mode = "task" }, Edge("e4", "plan", "review"), Edge("e5", "build", "review", "optional")]);
        var switched = await host.Host.PutJson(Input(looped.Id, "Looped then orchestrated", orchestrated), "/api/flows").Receive<SavedFlow>();
        using var row = JsonDocument.Parse((await LoadFlowAsync(looped.Id)).Definition);
        var cancelled = await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{running!.Id}/cancel").Receive<FlowExecutionView>();
        var permission = switched!.Definition.Edges[0];

        Assert.Equal((2, FlowKinds.Orchestrated), (switched.Version, switched.Definition.Kind));
        Assert.Equal(((int?)3, "task"), (permission.MaxCalls, permission.Mode));
        Assert.False(row.RootElement.TryGetProperty("loops", out _));
        Assert.Equal(["entry", "maxCalls", "mode"], NewFieldsOf(row.RootElement));
        Assert.Equal((1, (string?)null, "e3"), (cancelled!.FlowVersion, cancelled.Definition.Kind, Assert.Single(cancelled.Definition.Loops!).ClosingEdge));
        Assert.All(cancelled.Definition.Nodes, node => Assert.Null(node.Entry));

        await DeleteAsync(looped.Id);
    }

    // A definition saved by an earlier version, saved twice and read back twice (the answers and the row), keeps every edge with its call
    // settings, merges none (two edges have the same ones) and writes none into the others; each save is the next version.
    [Fact]
    public async Task An_orchestrated_flow_saved_and_read_twice_keeps_every_edge_and_its_settings_and_each_save_is_the_next_version()
    {
        var definition = Permissions();
        var first = await host.Host.PutJson(Input(null, "Coordinate twice", definition), "/api/flows").Receive<SavedFlow>();
        var firstRow = await LoadFlowAsync(first!.Id);
        var second = await host.Host.PutJson(Input(first.Id, "Coordinate twice", first.Definition), "/api/flows").Receive<SavedFlow>();
        var secondRow = await LoadFlowAsync(first.Id);
        using var stored = JsonDocument.Parse(secondRow.Definition);

        Assert.Equal((1, 2, 2), (first.Version, second!.Version, secondRow.Version));
        Assert.All(new[] { first.Definition, second.Definition, FlowJson.Parse(firstRow.Definition), FlowJson.Parse(secondRow.Definition) }, read => Assert.Equal(Canonical(definition), Canonical(read)));
        Assert.Equal(["e1", "e2", "e3", "e4"], second.Definition.Edges.Select(edge => edge.Id));
        Assert.Equal(["entry", "maxCalls", "mode", "maxCalls", "mode", "maxCalls", "mode"], NewFieldsOf(stored.RootElement));

        await DeleteAsync(first.Id);
    }

    // A save PowerLoom refuses (an invalid definition, an entry agent that isn't configured, a name another flow has)
    // changes nothing: the row keeps its definition, its version and its saved time, and the next good save is version 2.
    [Fact]
    public async Task A_refused_save_of_an_orchestrated_flow_leaves_its_definition_and_version_as_they_were()
    {
        var saved = await host.Host.PutJson(Input(null, "Coordinate, then refused", Permissions()), "/api/flows").Receive<SavedFlow>();
        var other = await host.Host.PutJson(Input(null, "Another flow"), "/api/flows").Receive<SavedFlow>();
        var before = await LoadFlowAsync(saved!.Id);
        var twoEntries = Permissions() with { Nodes = Permissions().Nodes.Select(Entry).ToList() };
        var unconfigured = Permissions() with { Nodes = [.. Permissions().Nodes.SkipLast(1), Entry(Agent("coordinate", "nobody", "planning"))] };

        Assert.Contains("exactly one entry node, but 4 are marked", await RefusedAsync(Input(saved.Id, "Coordinate, then refused", twoEntries), 400));
        Assert.Contains("agent \"nobody\" is not configured", await RefusedAsync(Input(saved.Id, "Coordinate, then refused", unconfigured), 400));
        Assert.Contains("already has a flow named \"Another flow\"", await RefusedAsync(Input(saved.Id, "Another flow", Permissions()), 409));

        var after = await LoadFlowAsync(saved.Id);
        var next = await host.Host.PutJson(Input(saved.Id, "Coordinate, then refused", Permissions()), "/api/flows").Receive<SavedFlow>();

        Assert.Equal((before.Version, before.Name, before.Definition, before.UpdatedAt), (after.Version, after.Name, after.Definition, after.UpdatedAt));
        Assert.Equal((1, 2), (after.Version, next!.Version));

        await DeleteAsync(saved.Id);
        await DeleteAsync(other!.Id);
    }

    private static FlowTargetInput NewTaskOn(int pbiId, string title = "Plan the PBI") => new("new-task", pbiId, null, title, "Details");

    private static FlowInput Input(string? id, string name, FlowDefinitionInput? definition = null) => new(id, PowerLoomHost.Vault, name, definition ?? TwoSteps());

    // plan → build (required), and build → plan (optional, a hand-back) when asked.
    private static FlowDefinitionInput TwoSteps(bool optionalReview = false)
    {
        List<FlowEdgeInput> edges = [Edge("e2", "plan", "build")];

        if (optionalReview)
            edges.Add(Edge("e3", "build", "plan", "optional"));

        return new FlowDefinitionInput([Agent("plan", Planner, "planning"), Agent("build", Builder, "implementation")], edges);
    }


    private static FlowNodeInput Agent(string id, string agent, string kind) => new(id, "agent", agent, kind, "{kind} for {flow}", 1, new FlowPosition(320, 80));

    private static FlowEdgeInput Edge(string id, string from, string to, string kind = "required") => new(id, from, to, kind);

    private static FlowDefinitionInput Orchestrated(List<FlowNodeInput> nodes, List<FlowEdgeInput> edges) => new(nodes, edges, Kind: FlowKinds.Orchestrated);

    private static FlowNodeInput Entry(FlowNodeInput node) => node with { Entry = true };

    private static FlowDefinitionInput AsFixed(FlowDefinitionInput definition) => definition with { Kind = FlowKinds.Fixed };

    // A definition saved by an earlier version: the entry (the Coordinator) last on the canvas, two edges with their own call settings, a
    // third with the same ones as the second, and one without any.
    private static FlowDefinitionInput Permissions()
    {
        List<FlowNodeInput> nodes = [Agent("build", Builder, "implementation"), Agent("review", Builder, "review"), Agent("check", Builder, "review"), Entry(Agent("coordinate", Planner, "planning"))];
        List<FlowEdgeInput> edges = [Limited(Edge("e1", "coordinate", "build", "optional"), 1, "live"), Limited(Edge("e2", "coordinate", "review", "optional"), 7, "task"), Limited(Edge("e3", "coordinate", "check", "optional"), 7, "task"), Edge("e4", "coordinate", "build")];

        return Orchestrated(nodes, edges);
    }

    private static FlowEdgeInput Limited(FlowEdgeInput edge, int maxCalls, string mode) => edge with { MaxCalls = maxCalls, Mode = mode };

    // One comparable text for a definition, whichever answer or row it was read from: the stored form (FlowJson).
    private static string Canonical(FlowDefinitionInput definition) => FlowJson.Serialize(definition);

    // The node and edge fields stage 3b added, wherever a stored definition holds one.
    private static List<string> NewFieldsOf(JsonElement definition)
    {
        var entries = definition.GetProperty("nodes").EnumerateArray().Where(node => node.TryGetProperty("entry", out _)).Select(_ => "entry");
        var settings = definition.GetProperty("edges").EnumerateArray().SelectMany(edge => EdgeSettings.Where(name => edge.TryGetProperty(name, out _)));

        return entries.Concat(settings).ToList();
    }

    private Task<string> RefusedAsync(FlowInput input, int status) => RefusedAsync(input, "/api/flows", status, put: true);

    private async Task<string> RefusedAsync(object input, string url, int status, bool put = false)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            if (put)
                scenario.Put.Json(input).ToUrl(url);
            else
                scenario.Post.Json(input).ToUrl(url);
            scenario.StatusCodeShouldBe(status);
        });

        return await DetailOfAsync(result);
    }

    private async Task<string> RefusedDeleteAsync(string id, int status, string vault = PowerLoomHost.Vault)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Delete.Url($"/api/flows/{id}?vault={vault}");
            scenario.StatusCodeShouldBe(status);
        });

        return await DetailOfAsync(result);
    }

    // The problem's detail as written (the raw body escapes the quotes around ids).
    private static async Task<string> DetailOfAsync(IScenarioResult result)
    {
        using var problem = JsonDocument.Parse(await result.ReadAsTextAsync());

        return problem.RootElement.GetProperty("detail").GetString() ?? "";
    }

    private Task DeleteAsync(string id)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Delete.Url($"/api/flows/{id}?vault={PowerLoomHost.Vault}");
            scenario.StatusCodeShouldBeOk();
        });
    }

    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await SeedAgentAsync(db, Planner, ["planning"]);
        await SeedAgentAsync(db, Builder, ["implementation", "review"]);
        await _ado.EnableAsync(db);

        if (!await db.WorkItems.AnyAsync(row => row.AdoId == AdoId))
            db.WorkItems.Add(new WorkItem { AdoId = AdoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Flow PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });

        if (!await db.LocalItems.AnyAsync(row => row.Id == TaskId))
            db.LocalItems.Add(new LocalItem { Id = TaskId, Kind = "planning", PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Plan the flow PBI", Status = ItemStatus.Open, Assignee = "agent:*", HeldBy = "[]" });

        await db.SaveChangesAsync();
    }

    private static Task SeedAgentAsync(PowerLoomDbContext db, string id, string[] handles)
    {
        var definition = JsonSerializer.Serialize(new { id, label = id, enabled = false, handles });

        return db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({id}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    private async Task WithDbAsync(Func<PowerLoomDbContext, Task> action)
    {
        using var scope = host.Host.Services.CreateScope();

        await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }

    private async Task<Flow> LoadFlowAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Flows.AsNoTracking().SingleAsync(flow => flow.Id == id);
    }

    private async Task<bool> FlowExistsAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Flows.AnyAsync(flow => flow.Id == id);
    }

    private async Task<bool> ExecutionExistsAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.AnyAsync(execution => execution.Id == id);
    }
}
