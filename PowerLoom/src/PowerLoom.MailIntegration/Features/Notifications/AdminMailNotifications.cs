using Microsoft.EntityFrameworkCore;
using PowerLoom.MailIntegration.Features.Notifications.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Notifications;

// The stored notices of mails from the admin address: what a new one adds, what the apps list (the newest few of the vault's unseen
// ones with the count of all of them, in one query), and Dismiss.
public sealed class AdminMailNotifications(PowerLoomDbContext db)
{
    public const int MaxListed = 5;

    // Once per mailbox and message: a mail handled again (a retry) adds no second notice.
    public async Task<bool> AddAsync(AdminMailNotification notification, CancellationToken cancellation)
    {
        var exists = await db.AdminMailNotifications.AnyAsync(row => row.Vault == notification.Vault && row.MailboxId == notification.MailboxId && row.MessageId == notification.MessageId, cancellation);

        if (exists)
            return false;

        db.AdminMailNotifications.Add(notification);
        await db.SaveChangesAsync(cancellation);

        return true;
    }

    public async Task<AdminMailNotices> UnseenAsync(string vault, CancellationToken cancellation)
    {
        var rows = await db.AdminMailNotifications.AsNoTracking()
            .Where(row => row.Vault == vault && !row.Seen)
            .OrderByDescending(row => row.ReceivedAt)
            .ThenByDescending(row => row.Id)
            .Take(MaxListed)
            .Select(row => new
            {
                Notice = new AdminMailNotice(row.Id, row.Sender, row.Subject, row.ReceivedAt, row.InboxKind, row.InternetMessageId),
                Total = db.AdminMailNotifications.Count(other => other.Vault == vault && !other.Seen),
            })
            .ToListAsync(cancellation);

        return new AdminMailNotices(rows.Select(row => row.Notice).ToList(), rows.FirstOrDefault()?.Total ?? 0);
    }

    // False when there is no such notice. A notice already dismissed is dismissed still.
    public async Task<bool> DismissAsync(long id, CancellationToken cancellation)
    {
        var changed = await db.AdminMailNotifications.Where(row => row.Id == id && !row.Seen).ExecuteUpdateAsync(set => set.SetProperty(row => row.Seen, true), cancellation);

        return changed > 0 || await db.AdminMailNotifications.AnyAsync(row => row.Id == id, cancellation);
    }
}
