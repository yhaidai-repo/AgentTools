using Microsoft.EntityFrameworkCore;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.Sync.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Sync;

// The record of the mails the sync has seen (`mail_message`), once per vault, mailbox and provider message id: what a mail is, whether it
// has been handled, and how often it was tried. An attempt is counted BEFORE the mail is fetched, so a mail that hangs or kills the run
// still uses up its attempts and is parked (Failed) after MailStatuses.MaxAttempts: it can't stall the mailbox for ever. A mail with a
// settled status is never handled again. This is an extra guard behind the provider's own cursor, which already says what is new.
public sealed class MailLedger(PowerLoomDbContext db)
{
    private static readonly string[] Settled = [MailStatuses.Handled, MailStatuses.Failed, MailStatuses.Skipped];

    // Of `messageIds`, those the ledger settled: handled, parked, or set aside as too large. The pending ones are tried again.
    public async Task<HashSet<string>> SettledAsync(string vault, string mailboxId, IReadOnlyCollection<string> messageIds, CancellationToken cancellation)
    {
        var settled = await db.MailMessages.AsNoTracking()
            .Where(row => row.Vault == vault && row.MailboxId == mailboxId && messageIds.Contains(row.MessageId) && Settled.Contains(row.Status))
            .Select(row => row.MessageId)
            .ToListAsync(cancellation);

        return settled.ToHashSet();
    }

    // The mails of the mailbox that failed before and are waiting for another try, oldest first.
    public async Task<List<MailRef>> PendingAsync(string vault, string mailboxId, int take, CancellationToken cancellation)
    {
        var rows = await db.MailMessages.AsNoTracking()
            .Where(row => row.Vault == vault && row.MailboxId == mailboxId && row.Status == MailStatuses.Pending)
            .OrderBy(row => row.ReceivedAt)
            .Take(take)
            .Select(row => new { row.MessageId, row.FetchKey, row.ReceivedAt, row.SizeBytes })
            .ToListAsync(cancellation);

        return rows.Select(row => new MailRef(row.MessageId, row.FetchKey, new DateTimeOffset(DateTime.SpecifyKind(row.ReceivedAt, DateTimeKind.Utc)), row.SizeBytes)).ToList();
    }

    // Counts an attempt and saves it before anything is fetched. Null when the mail has used up its attempts: it is parked instead.
    public async Task<MailMessage?> BeginAttemptAsync(string vault, string mailboxId, MailRef mail, CancellationToken cancellation)
    {
        var row = await RowAsync(vault, mailboxId, mail, cancellation) ?? db.MailMessages.Add(RowOf(vault, mailboxId, mail, MailStatuses.Pending)).Entity;

        row.Attempts += 1;

        if (row.Attempts > MailStatuses.MaxAttempts)
        {
            row.Status = MailStatuses.Failed;
            row.Error = $"Parked: {MailStatuses.MaxAttempts} attempts did not finish (the fetch hung or the run was cancelled).";
        }
        else
        {
            row.Status = MailStatuses.Pending;
        }

        await db.SaveChangesAsync(cancellation);

        return row.Status == MailStatuses.Failed ? null : row;
    }

    public async Task DescribeAsync(MailMessage row, ParsedMail parsed, CancellationToken cancellation)
    {
        row.Subject = parsed.Subject;
        row.Sender = parsed.From;
        await db.SaveChangesAsync(cancellation);
    }

    public async Task KeepCopyAsync(MailMessage row, byte[] eml, CancellationToken cancellation)
    {
        row.Eml = eml;
        await db.SaveChangesAsync(cancellation);
    }

    public async Task SettleAsync(MailMessage row, CancellationToken cancellation)
    {
        row.Status = MailStatuses.Handled;
        row.Error = null;
        await db.SaveChangesAsync(cancellation);
    }

    // A mail over the size cap is set aside without being (or after being only partly) fetched.
    public async Task SkipAsync(string vault, string mailboxId, MailRef mail, string reason, CancellationToken cancellation)
    {
        db.ChangeTracker.Clear();

        var row = await RowAsync(vault, mailboxId, mail, cancellation) ?? db.MailMessages.Add(RowOf(vault, mailboxId, mail, MailStatuses.Skipped)).Entity;

        row.Status = MailStatuses.Skipped;
        row.Error = reason;
        await db.SaveChangesAsync(cancellation);
    }

    // The attempt failed (it was counted when it began): the mail waits for another try, or is parked after MaxAttempts. True when parked.
    public async Task<bool> FailAsync(string vault, string mailboxId, MailRef mail, string error, CancellationToken cancellation)
    {
        db.ChangeTracker.Clear();

        var row = await RowAsync(vault, mailboxId, mail, cancellation) ?? db.MailMessages.Add(RowOf(vault, mailboxId, mail, MailStatuses.Pending)).Entity;

        row.Attempts = Math.Max(row.Attempts, 1);
        row.Error = error;
        row.Status = row.Attempts >= MailStatuses.MaxAttempts ? MailStatuses.Failed : MailStatuses.Pending;
        await db.SaveChangesAsync(cancellation);

        return row.Status == MailStatuses.Failed;
    }

    // A mailbox that started over (changed identity, lost cursor) leaves the mails it was retrying behind: they belong to the old position.
    public Task ParkPendingAsync(string vault, string mailboxId, string reason, CancellationToken cancellation)
    {
        return db.MailMessages.Where(row => row.Vault == vault && row.MailboxId == mailboxId && row.Status == MailStatuses.Pending)
            .ExecuteUpdateAsync(set => set.SetProperty(row => row.Status, MailStatuses.Failed).SetProperty(row => row.Error, reason), cancellation);
    }

    public async Task ForgetMailboxAsync(string vault, string mailboxId, CancellationToken cancellation)
    {
        await db.MailMessages.Where(row => row.Vault == vault && row.MailboxId == mailboxId).ExecuteDeleteAsync(cancellation);
        await db.AdminMailNotifications.Where(row => row.Vault == vault && row.MailboxId == mailboxId).ExecuteDeleteAsync(cancellation);
    }

    // Mails past the retention are forgotten with their stored copies, and so are the notifications dismissed by then (an unseen one stays).
    public async Task ForgetOldAsync(string vault, DateTime before, CancellationToken cancellation)
    {
        await db.MailMessages.Where(row => row.Vault == vault && row.CreatedAt < before).ExecuteDeleteAsync(cancellation);
        await db.AdminMailNotifications.Where(row => row.Vault == vault && row.Seen && row.CreatedAt < before).ExecuteDeleteAsync(cancellation);
    }

    // The mails given up, per mailbox, in one query.
    public async Task<Dictionary<string, int>> FailedCountsAsync(string vault, IReadOnlyCollection<string> mailboxIds, CancellationToken cancellation)
    {
        var counts = await db.MailMessages.AsNoTracking()
            .Where(row => row.Vault == vault && mailboxIds.Contains(row.MailboxId) && row.Status == MailStatuses.Failed)
            .GroupBy(row => row.MailboxId)
            .Select(group => new { MailboxId = group.Key, Count = group.Count() })
            .ToListAsync(cancellation);

        return counts.ToDictionary(entry => entry.MailboxId, entry => entry.Count);
    }

    private Task<MailMessage?> RowAsync(string vault, string mailboxId, MailRef mail, CancellationToken cancellation)
    {
        return db.MailMessages.SingleOrDefaultAsync(entry => entry.Vault == vault && entry.MailboxId == mailboxId && entry.MessageId == mail.MessageId, cancellation);
    }

    private static MailMessage RowOf(string vault, string mailboxId, MailRef mail, string status)
    {
        return new MailMessage { Vault = vault, MailboxId = mailboxId, MessageId = mail.MessageId, FetchKey = mail.FetchKey, SizeBytes = mail.SizeBytes, Subject = "", Sender = "", ReceivedAt = mail.ReceivedAt.UtcDateTime, Status = status };
    }
}
