namespace PowerLoom.MailIntegration.Features.Trusted.Models;

// The whole list replaces the saved one; null or empty clears it.
public sealed record SaveTrustedAddressesRequest(IReadOnlyList<string>? Addresses);
