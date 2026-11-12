namespace PowerLoom.MailIntegration.Client.Imap.Models;

// Where an IMAP folder is now: its UIDVALIDITY (a new one means the UIDs started over) and the highest UID it has.
public sealed record ImapPosition(uint UidValidity, uint LastUid);
