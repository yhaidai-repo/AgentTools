using System.Text.Json;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// The checklist the run saves (plan_update), in place of the one its task keeps.
public sealed class CoordinationPlanOutputHandler : IRunOutputHandler
{
    public string Kind => "coordination-plan";

    public bool IsJournaled => false;

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<CoordinationPlanOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var items = read.Value.Items.Select(item => new CoordinationPlanItem(item.Item.Trim(), item.State)).ToList();
        var plan = new CoordinationPlan(items, context.RunId, DateTime.UtcNow);

        return await CoordinationRecordWriter.ChangeAsync(context, record => CoordinationRules.WithPlan(record, plan), cancellation);
    }
}
