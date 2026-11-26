using System.Net;
using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Agents;

// record_decision and plan_update: a run keeps its decisions and checklist with its own task, through the run's outputs.
[Collection(PowerLoomCollection.Name)]
public sealed class CoordinationOutputsTests(PowerLoomHost host)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    [Fact]
    public async Task A_decision_and_a_checklist_are_kept_with_the_runs_task_beside_its_other_data_and_add_no_output_line()
    {
        var runId = await SeedRunAsync("CO-779301-001");

        await PostAsync(runId, Decision(runId, "decision:1", " Plan first ", assumption: true));
        await PostAsync(runId, Plan(new CoordinationPlanItemOutput("Check", "pending")));
        await PostAsync(runId, Plan(new CoordinationPlanItemOutput("Check", "done")));

        var task = await TaskAsync("CO-779301-001");
        var record = CoordinationData.Of(task.Data);
        var decision = Assert.Single(record.Decisions);

        Assert.Equal(("Plan first", "Because.", true, runId), (decision.What, decision.Why, decision.Assumption, decision.RunId));
        Assert.Equal([new CoordinationPlanItem("Check", "done")], record.Plan!.Items);
        Assert.Equal(runId, record.Plan.RunId);
        Assert.Equal(3, record.Revision);
        Assert.Equal(["Q-1"], ItemData.StringsOf(task.Data, "dependsOn"));
        Assert.Null(await DbAsync(db => db.AgentRuns.AsNoTracking().Where(run => run.Id == runId).Select(run => run.Outputs).SingleAsync()));
    }

    [Fact]
    public async Task A_retried_decision_step_is_written_once_and_decisions_sent_together_all_land()
    {
        var runId = await SeedRunAsync("CO-779302-001");
        var first = Decision(runId, "decision:a", "First");

        await PostAsync(runId, first);
        await PostAsync(runId, first);
        await Task.WhenAll(Enumerable.Range(1, 6).Select(number => PostAsync(runId, Decision(runId, $"decision:{number}", $"Together {number}"))));

        var record = CoordinationData.Of((await TaskAsync("CO-779302-001")).Data);

        Assert.Equal(7, record.Decisions.Count);
        Assert.Equal(7, record.Decisions.Select(decision => decision.What).Distinct().Count());
    }

    [Fact]
    public async Task A_refused_record_and_a_run_without_a_task_write_nothing()
    {
        var runId = await SeedRunAsync("CO-779303-001");
        var sessionRun = await SeedSessionRunAsync(runId);

        await RefuseAsync(runId, Plan(new CoordinationPlanItemOutput("Check", "later")));
        await RefuseAsync(runId, Decision(runId, "decision:long", new string('x', CoordinationRules.MaxWhatLength + 1)));
        await RefuseAsync(sessionRun, Decision(sessionRun, "decision:session", "From a session"));

        Assert.False(ItemData.Has((await TaskAsync("CO-779303-001")).Data, ItemData.CoordinationKey));
    }

    private static RunOutput Output(string kind, object payload) => new(kind, JsonSerializer.SerializeToElement(payload, Json));

    private static RunOutputsRequest Decision(long runId, string stepKey, string what, bool assumption = false)
    {
        return new RunOutputsRequest(runId, stepKey, [Output("coordination-decision", new CoordinationDecisionOutput(what, "Because.", assumption))]);
    }

    private static RunOutputsRequest Plan(params CoordinationPlanItemOutput[] items)
    {
        return new RunOutputsRequest(null, null, [Output("coordination-plan", new CoordinationPlanOutput([.. items]))]);
    }

    private Task PostAsync(long runId, RunOutputsRequest request)
    {
        return host.Host.Scenario(scenario => scenario.Post.Json(request).ToUrl($"/api/runs/{runId}/outputs"));
    }

    private Task RefuseAsync(long runId, RunOutputsRequest request)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"/api/runs/{runId}/outputs");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });
    }

    private Task<long> SeedRunAsync(string taskId)
    {
        return DbAsync(async db =>
        {
            db.LocalItems.Add(new LocalItem { Id = taskId, Kind = "coordination", Vault = PowerLoomHost.Vault, Title = "Coordinate", Status = ItemStatus.InProgress, Assignee = "agent:coordinator", Data = """{"dependsOn":["Q-1"]}""", HeldBy = "[]" });

            var run = new AgentRun { ItemId = taskId, Stage = "coordinator", Outcome = RunOutcome.Running };

            db.AgentRuns.Add(run);
            await db.SaveChangesAsync();

            return run.Id;
        });
    }

    private Task<long> SeedSessionRunAsync(long parentRunId)
    {
        return DbAsync(async db =>
        {
            var run = new AgentRun { Stage = "reviewer", Outcome = RunOutcome.Running, ParentRunId = parentRunId };

            db.AgentRuns.Add(run);
            await db.SaveChangesAsync();

            return run.Id;
        });
    }

    private Task<LocalItem> TaskAsync(string taskId) => DbAsync(db => db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == taskId));

    private async Task<T> DbAsync<T>(Func<PowerLoomDbContext, Task<T>> action)
    {
        using var scope = host.Host.Services.CreateScope();

        return await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }
}
