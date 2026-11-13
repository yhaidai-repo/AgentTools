namespace PowerLoom.MailIntegration.Client.Models.Gmail;

public sealed record GmailListDto(List<GmailMessageIdDto>? Messages, string? NextPageToken);
