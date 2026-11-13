namespace PowerLoom.MailIntegration.Client.Models.Gmail;

public sealed record GmailHistoryDto(List<GmailHistoryRecordDto>? History, string? NextPageToken, string? HistoryId);
