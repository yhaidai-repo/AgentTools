namespace PowerLoom.ConfluenceIntegration.Features.Connection.Models;

// The check's outcome as the Integrations page shows it: a failed check is an answer, not an error.
public sealed record ConfluenceCheck(bool Ok, string Message);
