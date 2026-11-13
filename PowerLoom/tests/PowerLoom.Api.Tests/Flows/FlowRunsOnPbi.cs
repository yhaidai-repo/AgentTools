using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Contracts;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Api.Tests.Flows;

// A PBI is no run target any more (plan AB): a run on one goes the way a sync event on the PBI starts it, with the first task made
// on the PBI. The tests that only need an execution on a PBI start it here, with a recorded event of its own.
internal static class FlowRunsOnPbi
{
    public static bool IsPbiTarget(RunFlowInput input) => input.Target.Kind == FlowTargetKinds.Pbi;

    public static Task<FlowExecutionView> RunAsync(PowerLoomHost host, string flowId, RunFlowInput input) => RunAsync(host, flowId, input, FlowTriggers.NewPbi, null);

    public static async Task<FlowExecutionView> RunAsync(PowerLoomHost host, string flowId, RunFlowInput input, string trigger, IReadOnlyList<SyncTriggerBug>? bugs)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var executions = scope.ServiceProvider.GetRequiredService<FlowExecutions>();
        var raised = new SyncTriggerRaised(input.Vault, trigger, $"test-{Guid.NewGuid():N}", new SyncTriggerPayload("A PBI", "", PbiId: input.Target.PbiId, Bugs: bugs));
        var eventId = await FlowTriggerEvents.RecordAsync(db, raised, FlowTriggerOutcomes.Started, CancellationToken.None);
        var target = new FlowTargetInput(FlowTargetKinds.NewTask, input.Target.PbiId, null);
        var started = await executions.RunAsync(flowId, new RunFlowInput(input.Vault, target), new TriggeredRun(eventId!.Value, raised.Trigger, raised.Payload), CancellationToken.None);

        Assert.True(started.Ok, started.Ok ? "" : started.Problem.Detail);

        return await executions.ViewAsync(started.Value!, CancellationToken.None);
    }
}
