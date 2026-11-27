namespace PowerLoom.MailIntegration.Features.Trusted.Models;

// The saved trusted addresses and the report address from .env (null while none is set), which is trusted as well.
public sealed record TrustedAddressesSummary(IReadOnlyList<string> Addresses, string? ReportAddress);
