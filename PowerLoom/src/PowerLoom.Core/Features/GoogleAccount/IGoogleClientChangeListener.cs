namespace PowerLoom.Features.GoogleAccount;

// Told when a vault's Google OAuth client ID is replaced: a token made with the old client is of no use with the new one. The Google
// integration raises it; other integrations that sign in with the client (Gmail mailboxes) clear what they kept.
public interface IGoogleClientChangeListener
{
    Task ClientChangedAsync(string vault, CancellationToken cancellation);
}
