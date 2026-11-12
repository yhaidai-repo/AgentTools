using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.MailIntegration.Settings;

// The sync's bookkeeping, one value per mailbox (key `mailState:<id>`), apart from the settings: only the sync writes it, and two
// mailboxes never write the same value.
public sealed class MailStateStore(PowerLoomDbContext db)
{
    private static string KeyOf(string mailboxId) => $"mailState:{mailboxId}";

    public Task<MailboxState?> ReadAsync(string vault, string mailboxId, CancellationToken cancellation) => VaultSettings.ReadAsync<MailboxState>(db, vault, KeyOf(mailboxId), cancellation);

    public Task SaveAsync(string vault, string mailboxId, MailboxState state, CancellationToken cancellation) => VaultSettings.SaveAsync(db, vault, KeyOf(mailboxId), state, cancellation);

    public Task DeleteAsync(string vault, string mailboxId, CancellationToken cancellation) => VaultSettings.DeleteAsync(db, vault, KeyOf(mailboxId), cancellation);
}
