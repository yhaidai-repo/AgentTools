namespace DevSecrets.DevHub.Models;

// How much one checkout copy may take.
public sealed record CopyLimits(long MaxBytes, int MaxFiles, TimeSpan MaxTime)
{
    // The limit the next file would pass, or null.
    public string? PassedBy(int files, long bytes, TimeSpan elapsed)
    {
        if (files > MaxFiles)
            return $"the limit of {MaxFiles} files (DevHub:CopyMaxFiles)";

        if (bytes > MaxBytes)
            return $"the limit of {MaxBytes / (1024 * 1024)} MB (DevHub:CopyMaxMegabytes)";

        return elapsed > MaxTime ? $"the limit of {MaxTime.TotalSeconds:0} seconds (DevHub:CopyMaxSeconds, never more than the start timeout)" : null;
    }
}
