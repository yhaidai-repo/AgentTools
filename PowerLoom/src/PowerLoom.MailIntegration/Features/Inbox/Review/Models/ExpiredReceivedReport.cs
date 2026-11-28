namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// A settled received report past its keep period, and the bytes of its files.
public sealed record ExpiredReceivedReport(Guid Id, DateTime SettledAt, long Bytes);
