namespace DevHub.AppHost.Models;

// A further published port (for example a management UI). TargetPort is the container side; it defaults to Port.
internal sealed record PortMapping
{
    public int Port { get; init; }

    public int? TargetPort { get; init; }
}
