namespace PowerLoom.Features.Flows.Models;

// What an intake made of a mail (internal): the task's title and description, more fields for its data, the reason the mail must not
// be worked on (null when it may), and the key of the record the intake kept so that it can point it at the task.
public sealed record MailTaskIntake(string Title, string Description, IReadOnlyDictionary<string, object?> Data, string? Refusal, string RecordKey);
