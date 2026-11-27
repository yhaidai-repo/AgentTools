namespace PowerLoom.Api.Tests.Inbox;

// What a test report mail carries; ReportJson null leaves report.json out.
public sealed record MailParts(string? ReportJson, bool Marked = true, (string Name, string Type, byte[] Content)[]? Files = null, string? MessageId = null);
