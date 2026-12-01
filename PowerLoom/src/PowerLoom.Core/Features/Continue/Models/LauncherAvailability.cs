namespace PowerLoom.Features.Continue.Models;

// For every "Continue with <label>" button: the label, and why chats can't open (null when they can). SetUpVaults are the
// vaults the chosen app already prepared, for the vaults dialog's "Reconfigure with <label>".
public sealed record LauncherAvailability(string Label, string? Problem, string[] SetUpVaults);
