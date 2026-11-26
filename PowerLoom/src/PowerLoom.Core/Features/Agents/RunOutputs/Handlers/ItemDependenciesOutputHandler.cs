using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// A run that hands its work on and also asks something ends done, so nothing of its own waits for the answers: the agent tasks that
// carry the work on wait for them instead (their data.dependsOn, which the dispatcher checks). The set union keeps a repeat from adding an id twice.
// A task never waits for itself: one that both asked and carries the work on (a call that joined it) would never start.
public sealed class ItemDependenciesOutputHandler : IRunOutputHandler
{
    public string Kind => "item-dependencies";

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<ItemDependenciesOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var items = read.Value.ItemIds.Where(id => !ItemAliases.HasUnresolved(id)).ToArray();
        var added = read.Value.Add.Where(id => !ItemAliases.HasUnresolved(id)).ToList();
        var add = JsonSerializer.Serialize(added);

        if (items.Length > 0 && added.Count > 0)
            await context.Db.Database.ExecuteSqlAsync($$"""
                update local_item set data = jsonb_set(coalesce(data, '{}'::jsonb), '{dependsOn}', (
                    select coalesce(jsonb_agg(distinct e.dependency), '[]'::jsonb)
                    from jsonb_array_elements_text(coalesce(data->'dependsOn', '[]'::jsonb) || {{add}}::jsonb) as e(dependency)
                    where e.dependency <> local_item.id))
                where id = any({{items}})
                """, cancellation);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(null));
    }
}
