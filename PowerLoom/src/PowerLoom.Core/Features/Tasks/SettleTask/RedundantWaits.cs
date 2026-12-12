using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Tasks.SettleTask.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Tasks.SettleTask;

// A task that waits for a worker is woken when the worker closes, so the questions that worker asked or waits for need not be waited
// for as well: they would only draw a second marker for the same wait. Of the ids a settlement names, the ones another named open
// task waits for (its dependsOn or its "Waiting for ..." hold) or asked (its parent) are redundant.
public static class RedundantWaits
{
    // The ids a "Waiting for XT-1, Q-1" or "Waiting for you: Q-1" hold names; the copy of personItemIdsNamedBy in packages/core/src/flows.ts: change both together.
    private const string HoldIdsPattern = @"^Waiting for (?:you: )?([A-Z]+(?:-\d+)+(?:, [A-Z]+(?:-\d+)+)*)";

    public static async Task<List<RedundantWait>> DroppedAsync(PowerLoomDbContext db, IReadOnlyCollection<string> ids, CancellationToken cancellation)
    {
        if (ids.Count < 2)
            return [];

        var named = ids.ToArray();

        return await db.Database.SqlQuery<RedundantWait>($"""
            select distinct on (item.id) item.id as "Id", other.id as "ByTask", not (waited.is_waited) as "IsAsked"
            from local_item item
            join local_item other on other.id = any({named}) and other.id <> item.id and other.status in ('open', 'in-progress', 'blocked')
            cross join lateral (
                select (
                    case when jsonb_typeof(other.data->'dependsOn') = 'array' then other.data->'dependsOn' else '[]'::jsonb end @> to_jsonb(item.id)
                    or exists (
                        select 1
                        from jsonb_array_elements_text(other.held_by) as hold(reason)
                        cross join lateral regexp_split_to_table(substring(hold.reason from {HoldIdsPattern}), ', ') as held(id)
                        where held.id = item.id
                          and ((hold.reason ~ '^Waiting for [A-Z]+-\d' and other.status in ('open', 'blocked')) or (hold.reason like 'Waiting for you: %' and other.status = 'open'))
                    )
                ) as is_waited
            ) as waited
            where item.id = any({named}) and (waited.is_waited or item.parent_id = other.id)
            order by item.id, other.id
            """).ToListAsync(cancellation);
    }

    public static string Line(RedundantWait wait)
    {
        var relation = wait.IsAsked ? "asked it" : "waits for it";

        return $"Not waited for directly: {wait.Id} ({wait.ByTask} {relation})";
    }
}
