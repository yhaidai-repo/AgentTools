namespace PowerLoom.MailIntegration.Client.Models;

// What a mailbox has new since a cursor: the mails (oldest first), the cursor after them, whether more are waiting, and whether the
// cursor was lost (the provider no longer knows it: the sync starts again from the mailbox's position now).
public sealed record MailBatch(IReadOnlyList<MailRef> Mails, string Cursor, bool More = false, bool CursorLost = false)
{
    public static MailBatch Lost() => new([], "", false, true);
}
