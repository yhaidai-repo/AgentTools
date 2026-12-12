namespace DevSecrets.DevHub.Models;

// What the after-start worker check (hooks/Assert-WorkerConfig.ps1) found out about a background host, as it keeps it in
// the stack folder. Status: starting (written before the host starts), verified (the host read the files written for it),
// ok (and the jobs it started in the watch were all asked for) or failed (Reason says why; the AppHost stopped the host).
public sealed record WorkerCheckRecord(string Status, string? Reason, string[]? WorkersSeen)
{
    public const string Failed = "failed";

    public bool IsFailed => Status == Failed;

    public bool HasVerdict => IsFailed || Status is "verified" or "ok";

    public string Summary => IsFailed ? $"failed: {Reason}" : Status;
}
