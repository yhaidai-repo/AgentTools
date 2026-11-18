using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// The implementation agent's build as the owner's next version, with the inspect snapshot it was read from and the plan
// version it executed.
public sealed class BuildOutputHandler : IRunOutputHandler
{
    public string Kind => "build";

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<BuildOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var build = read.Value;
        var versions = await context.Db.Database.SqlQuery<int>($"""
            insert into implementation_snapshot(pbi_id, task_id, version, schema_version, inspect, build, plan_version, run_id)
            select {build.Owner.PbiId}::int, {build.Owner.TaskId}::text, coalesce(max(version), 0) + 1, {build.SchemaVersion}::smallint,
                {OutputPayloads.Raw(build.Inspect)}::jsonb, {OutputPayloads.Raw(build.Content)}::jsonb, {build.PlanVersion}::int, {context.RunId}
            from implementation_snapshot where pbi_id is not distinct from {build.Owner.PbiId}::int and task_id is not distinct from {build.Owner.TaskId}::text
            returning version as "Value"
            """).ToListAsync(cancellation);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(new { version = versions.Single() }, $"build v{versions.Single()}"));
    }
}
