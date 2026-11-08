namespace PowerLoom.Features.Cleanup.Models;

// What every cleaner gets: the vault, the settings, the moment the buffers count from, and whether to delete. A
// preview is a dry run whatever the settings say: cleaners read `DryRun`, never the setting itself.
public sealed record CleanupContext(string Vault, CleanupSettings Settings, DateTimeOffset Now, bool Preview = false)
{
    public bool DryRun => Preview || Settings.DryRun;

    // The latest moment an artefact may date from and still go; null when the store's cleanup is off (0 days).
    public DateTimeOffset? CutoffOf(int days) => days > 0 ? Now.AddDays(-days) : null;
}
