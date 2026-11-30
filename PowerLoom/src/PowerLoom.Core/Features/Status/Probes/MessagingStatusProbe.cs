using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Status.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Status.Probes;

// Wolverine's own tables in the `powerloom` schema, read directly: the inbox (waiting and scheduled messages) and the
// dead letters.
public sealed class MessagingStatusProbe(PowerLoomDbContext db)
{
    private const string IncomingStatus = "Incoming";
    private const string ScheduledStatus = "Scheduled";
    private const int MostKinds = 50;

    public async Task<MessagingStatus> ReadAsync(DateTimeOffset now, CancellationToken cancellation)
    {
        var byType = await db.Database.SqlQuery<TypeCount>($"select message_type as \"Type\", count(*)::int as \"Count\" from powerloom.wolverine_incoming_envelopes where status = {IncomingStatus} group by message_type").ToListAsync(cancellation);
        var scheduled = await db.Database.SqlQuery<int>($"select count(*)::int as \"Value\" from powerloom.wolverine_incoming_envelopes where status = {ScheduledStatus}").SingleAsync(cancellation);
        var deadLetters = await db.Database.SqlQuery<int>($"select count(*)::int as \"Value\" from powerloom.wolverine_dead_letters").SingleAsync(cancellation);
        var recent = await db.Database.SqlQuery<int>($"select count(*)::int as \"Value\" from powerloom.wolverine_dead_letters where sent_at >= {now.AddDays(-1)}").SingleAsync(cancellation);

        var kinds = await DeadLetterKindsAsync(cancellation);

        return new MessagingStatus(byType.Sum(entry => entry.Count), scheduled, deadLetters, recent, byType.ToDictionary(entry => entry.Type, entry => entry.Count), kinds);
    }

    // The count per cause is the database's GROUP BY: the dead letters list holds only the latest ones.
    private Task<List<DeadLetterKind>> DeadLetterKindsAsync(CancellationToken cancellation)
    {
        return db.Database.SqlQuery<DeadLetterKind>($"""
            select coalesce(message_type, '') as "MessageType", exception_type as "ExceptionType", substring(exception_message from '(\w+Saga)') as "Saga", count(*)::int as "Count"
            from powerloom.wolverine_dead_letters
            group by coalesce(message_type, ''), exception_type, substring(exception_message from '(\w+Saga)')
            order by count(*) desc
            limit {MostKinds}
            """).ToListAsync(cancellation);
    }

    private sealed record TypeCount(string Type, int Count);
}
