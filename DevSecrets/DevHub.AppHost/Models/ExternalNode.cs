namespace DevHub.AppHost.Models;

// A deployed instance the AppHost never starts: shown in the dashboard and health-checked over HTTP.
internal sealed record ExternalNode
{
    public string Name { get; init; } = "";

    public string Url { get; init; } = "";

    public string? Health { get; init; }
}
