namespace PowerLoom.MailIntegration.Client.Imap.Models;

// A mail an IMAP folder lists: its UID, when the server received it and its size.
public sealed record ImapMessage(uint Uid, DateTimeOffset ReceivedAt, long? SizeBytes);
