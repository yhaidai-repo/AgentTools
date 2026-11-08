namespace PowerLoom.Features.Cleanup.Models;

// One artefact the cleanup removed, or would remove in a dry run; `Error` when the removal failed. `Since` is the
// moment the artefact dates from, when its store knows it (the preview shows the age).
public sealed record CleanupAction(string Store, string Target, long Bytes, bool Deleted, string? Error = null, DateTimeOffset? Since = null)
{
    public static CleanupAction Planned(string store, string target, long bytes, DateTimeOffset? since = null) => new(store, target, bytes, false, null, since);

    public static CleanupAction Removed(string store, string target, long bytes, DateTimeOffset? since = null) => new(store, target, bytes, true, null, since);

    public static CleanupAction Failed(string store, string target, long bytes, string error, DateTimeOffset? since = null) => new(store, target, bytes, false, error, since);
}
