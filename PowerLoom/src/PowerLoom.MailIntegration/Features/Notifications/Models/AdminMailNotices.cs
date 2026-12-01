namespace PowerLoom.MailIntegration.Features.Notifications.Models;

// The unseen mails from the admin address of a vault: the newest few, and how many there are in all.
public sealed record AdminMailNotices(IReadOnlyList<AdminMailNotice> Items, int Total);
