namespace PowerLoom.Features.Continue.Models;

// For every "Continue with <label>" button: the label, and why chats can't open (null when they can). SetUpVaults are the
// vaults the chosen app already prepared, for the vaults dialog's "Reconfigure with <label>"; OutdatedVaults are those
// of them whose setup is older than the app's current one ("Configure again").
public sealed record LauncherAvailability(string Label, string? Problem, string[] SetUpVaults, string[] OutdatedVaults);
