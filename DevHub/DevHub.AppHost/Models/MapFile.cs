namespace DevHub.AppHost.Models;

// map.json beside the manifest: per project, a configuration key and the value it reads.
// A value is a value name, or a call to another resource ("@orders.url").
internal sealed record MapFile
{
    public Dictionary<string, Dictionary<string, string>> Projects { get; init; } = [];

    public Dictionary<string, string> Repos { get; init; } = [];
}
