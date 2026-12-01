using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using System.Text.Json;

namespace PowerLoom.Api.Tests.Flows;

// A running orchestrated execution of Lead (entry) -> Planner -> Builder over a target task, as the tests of what a Coordinator does in it
// need it: the entry's task in progress with a run that has not ended. The agents are disabled, so nothing claims their tasks unasked.
internal static class OrchestratedTestExecution
{
    public const string Lead = "orchestrated-lead";
    public const string Planner = "orchestrated-planner";
    public const string Builder = "orchestrated-builder";
    public const string FixAgent = "orchestrated-fixer";
    public const string IdMark = "-OE-";

    public static async Task SeedAgentsAsync(PowerLoomHost host)
    {
        await using var scope = host.Host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await SeedAgentAsync(db, Lead, ItemKinds.Planning);
        await SeedAgentAsync(db, Planner, ItemKinds.Research);
        await SeedAgentAsync(db, Builder, ItemKinds.Test);
    }

    /// <summary>An enabled agent that takes fix tasks, which the Ask gate of a Coordinator's fix task looks for.</summary>
    public static async Task SeedFixAgentAsync(PowerLoomHost host)
    {
        await using var scope = host.Host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await SeedAgentAsync(db, FixAgent, ItemKinds.Fix, enabled: true);
    }

    public static async Task CleanUpAsync(PowerLoomHost host)
    {
        await using var scope = host.Host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await FlowTestExecutions.CancelActiveAsync(db);
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id IN ({Lead}, {Planner}, {Builder}, {FixAgent})");
    }

    /// <summary>Starts the execution; the entry's target task belongs to the PBI when one is given. `withFixNode` adds a fix worker the entry calls.</summary>
    public static async Task<StartedExecution> StartAsync(PowerLoomHost host, string approval, int? pbiId = null, bool withFixNode = false)
    {
        var target = NewId("FT");
        var nodes = new List<FlowNodeInput> { new("lead", "agent", Lead, ItemKinds.Planning, "Coordinate {target}", 1, new FlowPosition(0, 0), Entry: true), new("plan", "agent", Planner, ItemKinds.Research, "Plan", 1, new FlowPosition(200, 0)), new("build", "agent", Builder, ItemKinds.Test, "Build", 1, new FlowPosition(400, 0)) };
        var edges = new List<FlowEdgeInput> { new("e1", "lead", "plan", "optional"), new("e2", "plan", "build", "optional") };

        if (withFixNode)
        {
            nodes.Add(new FlowNodeInput("fix", "agent", FixAgent, ItemKinds.Fix, "Fix", 1, new FlowPosition(200, 200)));
            edges.Add(new FlowEdgeInput("e3", "lead", "fix", "optional"));
        }

        var definition = new FlowDefinitionInput(nodes, edges, Kind: FlowKinds.Orchestrated);

        await using var scope = host.Host.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = target, Kind = ItemKinds.Planning, PbiId = pbiId, Vault = PowerLoomHost.Vault, Title = "Coordinate the archive check", Body = "Find who archives orders", Status = ItemStatus.Open, Assignee = "agent:*", Data = """{"createdBy":"user"}""", HeldBy = "[]" });
        await db.SaveChangesAsync();

        var flow = await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, $"Coordinate {target}", definition, Approval: approval), "/api/flows").Receive<SavedFlow>();
        var execution = await host.Host.PostJson(new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("task", null, target)), $"/api/flows/{flow!.Id}/run").Receive<FlowExecutionView>();
        var run = new AgentRun { ItemId = target, Stage = Lead, Outcome = RunOutcome.Running };

        // What the runner writes when a run of the entry's task begins: the task in progress and a run that has not ended.
        await db.LocalItems.Where(item => item.Id == target).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.InProgress));
        db.AgentRuns.Add(run);
        await db.SaveChangesAsync();

        return new StartedExecution(execution!.Id, target, run.Id);
    }

    public static string NewId(string prefix) => $"{prefix}{IdMark}{Guid.NewGuid():N}"[..22];

    private static Task SeedAgentAsync(PowerLoomDbContext db, string id, string kind, bool enabled = false)
    {
        var definition = JsonSerializer.Serialize(new { id, label = id, enabled, handles = new[] { kind }, waitFor = Array.Empty<string>(), limits = new { timeoutMinutes = 1 } });

        return db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({id}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }
}
