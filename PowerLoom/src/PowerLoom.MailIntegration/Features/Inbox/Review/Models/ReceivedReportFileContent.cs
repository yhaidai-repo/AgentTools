namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// A received file's bytes, as downloaded.
public sealed record ReceivedReportFileContent(string Name, string MediaType, byte[] Content);
