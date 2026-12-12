using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// The items of a run's commit in order. An item may name the ones before it by alias; a flow execution that was cancelled gets none
// (read with a shared row lock held to the end of the step, so a cancel waits for a commit in progress and none slips in after it).
public sealed class ItemsOutputHandler : IRunOutputHandler
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public string Kind => "items";

    public bool NeedsRun => false;

    public bool JournalIsOptional => true;

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<ItemsOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var refused = UnpushedBuildApprovals.ProblemOf(read.Value.Items) ?? AnsweredPermissionApprovals.ProblemOf(read.Value.Items) ?? InvalidStepTargets.ProblemOf(read.Value.Items);

        if (refused is not null)
            return Outcome<AppliedOutput>.Failure(refused);

        if (await ExecutionIsCancelledAsync(context, read.Value.ExecutionId, cancellation))
        {
            context.ItemsSkipped = true;

            return Outcome<AppliedOutput>.Success(AppliedOutput.Of(new ItemsResult([], [])));
        }

        await LockNodesAsync(context, read.Value, cancellation);

        var result = new ItemsResult([], []);
        var lines = new List<string>();

        foreach (var element in payload.GetProperty("items").EnumerateArray())
        {
            var text = ItemAliases.Resolve(element.GetRawText(), context.Aliases);

            if (context.ItemsSkipped && ItemAliases.HasUnresolved(text))
                continue;

            var resolved = OutputPayloads.Read<ItemSpec>(JsonDocument.Parse(text).RootElement, Kind);

            if (!resolved.Ok)
                return Outcome<AppliedOutput>.Failure(resolved.Problem);

            await WriteOneAsync(context, resolved.Value, result, lines, cancellation);
        }

        return Outcome<AppliedOutput>.Success(new AppliedOutput(result, lines));
    }

    // Every node lock of the batch, in one order, before the first write: two steps handing off to the same nodes in opposite orders never wait for each other.
    private static async Task LockNodesAsync(OutputContext context, ItemsOutput output, CancellationToken cancellation)
    {
        foreach (var key in output.Items.Where(item => item.Flow is { Joins: true }).Select(item => item.Flow!.NodeKey).Distinct().Order(StringComparer.Ordinal))
            await context.Db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtext({key}))", cancellation);
    }

    private static async Task WriteOneAsync(OutputContext context, ItemSpec spec, ItemsResult result, List<string> lines, CancellationToken cancellation)
    {
        var (id, created) = await ItemWriter.WriteAsync(context, spec, cancellation);

        result.Ids.Add(id);
        result.Created.Add(created);

        if (id is not null && spec.Alias is not null)
            context.Aliases[spec.Alias] = id;

        if (id is not null && spec.Output && (created || spec.Attach is null))
            lines.Add(id);
    }

    private static async Task<bool> ExecutionIsCancelledAsync(OutputContext context, string? executionId, CancellationToken cancellation)
    {
        if (executionId is null)
            return false;

        var statuses = await context.Db.Database.SqlQuery<string>($"select status as \"Value\" from flow_execution where id = {executionId} for share").ToListAsync(cancellation);

        return statuses.FirstOrDefault() == "cancelled";
    }
}
