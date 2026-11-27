namespace PowerLoom.DevHubIntegration.Features.DevHub.Models;

// The page's form. An empty URL means the default (the DevHub installed with PowerLoom, if any); an empty token keeps the saved one. BuildUnpushedBranches: agents may have DevHub build branches only PowerLoom's runner has (off unless sent). UseInstallation: forget the vault's own URL and token.
public sealed record SaveDevHubRequest(bool Enabled, string? Url, string? Token, bool BuildUnpushedBranches = false, bool UseInstallation = false);
