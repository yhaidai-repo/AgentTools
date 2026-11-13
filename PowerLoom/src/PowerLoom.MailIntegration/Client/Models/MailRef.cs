namespace PowerLoom.MailIntegration.Client.Models;

// A mail a mailbox lists. `MessageId` is the key PowerLoom handles it by: the provider's own id (Gmail id, Graph id, IMAP UIDVALIDITY:UID),
// never the Message-ID header, which the sender controls. `FetchKey` is what the provider needs to fetch it, `SizeBytes` its size when
// the provider says (checked against the cap before the mail is fetched).
public sealed record MailRef(string MessageId, string FetchKey, DateTimeOffset ReceivedAt, long? SizeBytes = null);
