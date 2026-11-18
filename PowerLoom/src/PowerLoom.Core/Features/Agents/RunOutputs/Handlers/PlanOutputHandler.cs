using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// The planning agent's plan as the owner's next version, with the inspect snapshot it was read from and the hash of what it
// was made from.
public sealed class PlanOutputHandler : IRunOutputHandler
{
    public string Kind => "plan";

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<PlanOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var plan = read.Value;
        var versions = await context.Db.Database.SqlQuery<int>($"""
            insert into planning_snapshot(pbi_id, task_id, version, schema_version, inspect, plan, pbi_content_hash, run_id)
            select {plan.Owner.PbiId}::int, {plan.Owner.TaskId}::text, coalesce(max(version), 0) + 1, {plan.SchemaVersion}::smallint,
                {OutputPayloads.Raw(plan.Inspect)}::jsonb, {OutputPayloads.Raw(plan.Content)}::jsonb, {plan.ContentHash}::text, {context.RunId}
            from planning_snapshot where pbi_id is not distinct from {plan.Owner.PbiId}::int and task_id is not distinct from {plan.Owner.TaskId}::text
            returning version as "Value"
            """).ToListAsync(cancellation);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(new { version = versions.Single() }, $"plan v{versions.Single()}"));
    }
}
