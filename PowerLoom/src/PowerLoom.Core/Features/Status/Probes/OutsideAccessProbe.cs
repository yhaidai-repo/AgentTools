using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Status.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Status.Probes;

// The agents' outside reads as the dashboard sees them: the open access requests (human tasks the runner wrote when a
// tool was refused) and the data access log's recent outside calls, of one vault when it is named (a vault's connections belong to it alone).
public sealed class OutsideAccessProbe(PowerLoomDbContext db)
{
    // How far back a call still says something about a system, and how many calls are read at most.
    private static readonly TimeSpan CallWindow = TimeSpan.FromDays(7);
    private const int MaxCalls = 2000;

    public async Task<OutsideAccessData> ReadAsync(DateTimeOffset now, string? vault, CancellationToken cancellation)
    {
        return new OutsideAccessData(await OpenRequestsAsync(vault, cancellation), await RecentCallsAsync(now, vault, cancellation));
    }

    private Task<List<OutsideAccessRequest>> OpenRequestsAsync(string? vault, CancellationToken cancellation)
    {
        return db.Database.SqlQuery<OutsideAccessRequest>($"""
            select id as "Id", title as "Title", data->'accessRequest'->>'kind' as "Kind", data->'accessRequest'->>'resource' as "Resource"
            from local_item
            where ({vault}::text is null or vault = {vault}) and kind = 'human' and status in ('open', 'in-progress') and data->'accessRequest' is not null
            order by created_at
            """).ToListAsync(cancellation);
    }

    private Task<List<OutsideCall>> RecentCallsAsync(DateTimeOffset now, string? vault, CancellationToken cancellation)
    {
        var since = now.Subtract(CallWindow).UtcDateTime;

        return db.Database.SqlQuery<OutsideCall>($"""
            select kind as "Kind", resource as "Resource", outcome as "Outcome", reason as "Reason", started_at as "StartedAt"
            from data_access
            where ({vault}::text is null or vault = {vault}) and kind = any({OutsideComponents.Kinds}) and started_at >= {since}
            order by started_at desc
            limit {MaxCalls}
            """).ToListAsync(cancellation);
    }
}
