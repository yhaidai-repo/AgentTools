namespace PowerLoom.DevHubIntegration.Settings.Models;

// What applies to a vault: its saved settings over the DevHub installed with PowerLoom.
public sealed record EffectiveDevHubSettings(bool Enabled, string Url, string Token, bool BuildUnpushedBranches, bool UsesInstallation);
