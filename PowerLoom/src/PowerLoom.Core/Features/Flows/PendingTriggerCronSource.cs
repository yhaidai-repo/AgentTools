using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PowerLoom.Contracts;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Flows;

// An event is recorded before its message is published, so a lost message leaves it pending and a message that died mid-run leaves a
// stale `running` claim; the Wolverine outbox is not used (hand-opened transactions around SQL), and this also covers a dead-lettered
// message. Waiting events have their own cap: one can wait for days on a person, and must not crowd out that recovery.
public sealed class PendingTriggerCronSource(IServiceScopeFactory scopes, IOptions<FlowTriggerOptions> options, ILogger<PendingTriggerCronSource> logger) : ICronSource
{
    public const string Cron = "* * * * *";

    private const int PendingMinutes = 3;
    private const int MaxPerTick = 50;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var lost = await LostAsync(db, cancellation);
        var due = await DueWaitingAsync(db, cancellation);

        return lost.Concat(due).Select(EntryOf).OfType<CronEntry>().ToList();
    }

    private static Task<List<SweptTriggerEvent>> LostAsync(PowerLoomDbContext db, CancellationToken cancellation)
    {
        var pendingSince = DateTime.UtcNow.AddMinutes(-PendingMinutes);
        var claimedSince = DateTime.UtcNow.AddMinutes(-FlowTriggerEvents.ClaimStaleMinutes);

        return db.FlowTriggerEvents.AsNoTracking()
            .Where(row => (row.Outcome == FlowTriggerOutcomes.Pending && row.RaisedAt < pendingSince)
                || (row.Outcome == FlowTriggerOutcomes.Running && row.ClaimedAt < claimedSince))
            .OrderBy(row => row.Id)
            .Take(MaxPerTick)
            .Select(row => new SweptTriggerEvent(row.Id, row.Vault, row.Trigger, row.SubjectKey, row.Payload))
            .ToListAsync(cancellation);
    }

    // Only the waiting events whose holder has ended, or that waited past the limit (the handler ends those as failed), are run again.
    private Task<List<SweptTriggerEvent>> DueWaitingAsync(PowerLoomDbContext db, CancellationToken cancellation)
    {
        var givenUpBefore = DateTime.UtcNow - options.Value.MaxWait;

        return db.FlowTriggerEvents.AsNoTracking()
            .Where(row => row.Outcome == FlowTriggerOutcomes.Waiting)
            .Where(row => row.WaitingSince < givenUpBefore
                || !db.FlowExecutions.Any(execution => execution.Id == row.WaitingFor && !FlowStatuses.Finished.Contains(execution.Status)))
            .OrderBy(row => row.WaitingSince)
            .Take(MaxPerTick)
            .Select(row => new SweptTriggerEvent(row.Id, row.Vault, row.Trigger, row.SubjectKey, row.Payload))
            .ToListAsync(cancellation);
    }

    private CronEntry? EntryOf(SweptTriggerEvent row)
    {
        var payload = ReadablePayloadOf(row);

        return payload is null ? null : new CronEntry($"trigger-event:{row.Id}", Cron, new SyncTriggerRaised(row.Vault, row.Trigger, row.SubjectKey, payload));
    }

    private SyncTriggerPayload? ReadablePayloadOf(SweptTriggerEvent row)
    {
        try
        {
            var payload = JsonSerializer.Deserialize<SyncTriggerPayload>(row.Payload, Json);

            if (payload is null)
            {
                logger.LogWarning("trigger event {Event}: its payload is empty, so the sweep skips it", row.Id);
            }

            return payload;
        }
        catch (JsonException error)
        {
            logger.LogWarning(error, "trigger event {Event}: its payload can't be read, so the sweep skips it", row.Id);

            return null;
        }
    }
}
