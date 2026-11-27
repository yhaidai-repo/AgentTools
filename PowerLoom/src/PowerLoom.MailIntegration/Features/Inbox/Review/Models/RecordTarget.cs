namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// Where a report's record is written: the vault of the report's task and the project from the records setting.
public sealed record RecordTarget(string Vault, string Project);
