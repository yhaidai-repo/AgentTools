namespace DevHub.AppHost.Models;

// The manifest with its map.json settings merged into each resource, for one values environment.
internal sealed record LoadedManifest(ProjectManifest Manifest, string Environment, string Directory);
