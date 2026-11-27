using System.Text.Json.Serialization;
using DevHub.AppHost.Manifest;

namespace DevHub.AppHost.Models;

// A resource uses a hook by name; Path (relative to the resource's repo) becomes the hook's {path} token.
[JsonConverter(typeof(HookReferenceConverter))]
internal sealed record HookReference
{
    public string Name { get; init; } = "";

    public string? Path { get; init; }
}
