namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// The record an approval led to; no reference when nothing is recorded.
public sealed record WrittenRecord(string? Reference);
