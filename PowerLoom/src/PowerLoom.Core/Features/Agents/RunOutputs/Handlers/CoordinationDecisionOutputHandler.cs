using System.Text.Json;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// A decision the run records (record_decision), added to the ones its task keeps.
public sealed class CoordinationDecisionOutputHandler : IRunOutputHandler
{
    public string Kind => "coordination-decision";

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<CoordinationDecisionOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var output = read.Value;
        var decision = new CoordinationDecision(output.What.Trim(), output.Why.Trim(), output.Assumption, context.RunId, DateTime.UtcNow);

        return await CoordinationRecordWriter.ChangeAsync(context, record => CoordinationRules.WithDecision(record, decision), cancellation);
    }
}
