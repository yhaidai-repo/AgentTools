namespace PowerLoom.MailIntegration.Client.Models.Gmail;

public sealed record GmailHistoryRecordDto(string Id, List<GmailHistoryAddedDto>? MessagesAdded);
