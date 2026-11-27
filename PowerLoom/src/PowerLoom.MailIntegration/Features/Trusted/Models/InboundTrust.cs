namespace PowerLoom.MailIntegration.Features.Trusted.Models;

// Whether PowerLoom may act on a received mail: the sender's address (the From header as written when it isn't one
// mailbox) and why it is trusted or refused, for the log.
public sealed record InboundTrust(bool Trusted, string Sender, string Reason);
