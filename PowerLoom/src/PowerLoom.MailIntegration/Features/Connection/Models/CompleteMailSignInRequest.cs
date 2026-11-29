namespace PowerLoom.MailIntegration.Features.Connection.Models;

// The provider's answer as Configuration's callback received it: `State` and `Code` (or `Error`) from the returned address.
public sealed record CompleteMailSignInRequest(string? State, string? Code, string? Error);
