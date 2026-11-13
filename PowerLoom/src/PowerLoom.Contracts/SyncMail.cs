namespace PowerLoom.Contracts;

// Read the vault's connected mailboxes now (the mail sync, plan AD): on the vault's import schedule, and from Backlog → Import now.
// Not IVaultScoped: it runs on its own sequential queue (MailIntegrationSetup), so a slow mailbox can't hold one of the shared vault
// slots; one queue also means one vault's mail syncs never overlap.
public sealed record SyncMail(string Vault);
