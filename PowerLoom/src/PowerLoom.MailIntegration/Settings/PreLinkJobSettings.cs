namespace PowerLoom.MailIntegration.Settings;

// The part of a stored `mail` value from before the vault had a LinkJob that LinkJobMigration reads.
public sealed record PreLinkJobSettings(List<PreLinkJobMailbox>? Mailboxes);
