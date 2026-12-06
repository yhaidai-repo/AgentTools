using System.Text.Json.Nodes;

namespace DevSecrets.DevHub.Models;

// One resource of manifest.json as the UI shows it: where it answers on this PC ("<app>-url" of values.local.json), where
// calls to it go in the environment (Remote) and every field of the resource as the file holds it (Resource).
public sealed record AppView(
    string Name,
    string? Note,
    string? LocalUrl,
    bool ConsumesBus,
    string[] Projects,
    AppRun? Run,
    RemoteTarget[] Remote,
    JsonObject Resource
);
