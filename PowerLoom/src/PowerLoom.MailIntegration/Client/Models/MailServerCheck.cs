namespace PowerLoom.MailIntegration.Client.Models;

// What one attempt against a mail server came to, in words the page shows.
public sealed record MailServerCheck(bool Ok, string Detail);
