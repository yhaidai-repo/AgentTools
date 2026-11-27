namespace DevHub.AppHost.Models;

// When a resource counts as ready. Every field that is set must hold; none set means ready once started.
internal sealed record HealthManifest
{
    // A path ("/health", polled on the resource's own endpoint) or a full URL (a value reference is allowed).
    public string? Url { get; init; }

    // For a full URL: any answer counts, an error status too (a dev certificate or a login redirect is no failure).
    public bool AnyResponse { get; init; }

    // A text the resource's log has to contain.
    public string? Log { get; init; }

    // The name of a process that has to run (for example a child the resource starts itself).
    public string? Process { get; init; }

    // A TCP port on localhost that has to accept connections.
    public int? Tcp { get; init; }
}
