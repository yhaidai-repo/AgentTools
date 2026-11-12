namespace PowerLoom.MailIntegration.Features.Sync.Models;

// How one mail went: handled or not, and whether the link job ran for it (the run then hands the vault-wide steps out once).
public sealed record MailHandleResult(bool Ok, bool LinkJobRan);
