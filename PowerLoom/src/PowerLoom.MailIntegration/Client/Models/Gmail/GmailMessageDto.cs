namespace PowerLoom.MailIntegration.Client.Models.Gmail;

public sealed record GmailMessageDto(string Id, string? InternalDate, long? SizeEstimate, string? Raw);
