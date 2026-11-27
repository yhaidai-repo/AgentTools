namespace PowerLoom.MailIntegration.Client.Models;

// An attachment of an outgoing mail.
public sealed record OutgoingFile(string Name, string MediaType, byte[] Content);
