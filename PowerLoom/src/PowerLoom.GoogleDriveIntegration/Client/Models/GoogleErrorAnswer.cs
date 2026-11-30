namespace PowerLoom.GoogleDriveIntegration.Client.Models;

// What Google's refusal means for the user: a plain sentence, and the page that turns an API on when that is the cause.
public sealed record GoogleErrorAnswer(string Message, string? ActivationUrl);
