using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Agents.RunOutputs;

// A run's outputs are a list of lines; a line already there keeps its first position.
public static class RunOutputLines
{
    public static async Task AppendAsync(PowerLoomDbContext db, long runId, IReadOnlyList<string> lines, CancellationToken cancellation)
    {
        if (lines.Count == 0 || runId == 0)
            return;

        var added = System.Text.Json.JsonSerializer.Serialize(lines);

        await db.Database.ExecuteSqlAsync($"""
            update agent_run set outputs = (select coalesce(jsonb_agg(value order by first_seen), '[]'::jsonb) from
                (select value, min(ordinality) as first_seen from jsonb_array_elements_text(coalesce(outputs, '[]'::jsonb) || {added}::jsonb)
                    with ordinality as entries(value, ordinality) group by value) as merged)
            where id = {runId}
            """, cancellation);
    }
}
