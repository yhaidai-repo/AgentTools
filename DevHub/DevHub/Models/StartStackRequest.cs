using System.Text.Json;

namespace DevSecrets.DevHub.Models;

// Owner: who started the stack (PowerLoom passes its run); only the owner's DELETE stops it. Environment: the values file
// (values.<environment>.json) for everything that doesn't run locally; none = the manifest's default. Config: per service,
// what a "configurable" resource of manifest.json takes (e.g. the background host's workers). Project: the manifest to
// run; none = DevHub's default project. Checkouts: per repo, a checkout on this PC on that branch to build a copy of,
// uncommitted and ignored files included (instead of the branch's worktree).
public sealed record StartStackRequest(
    string[] Services,
    string? Branch,
    int? TtlMinutes,
    string? Owner,
    string? Environment = null,
    Dictionary<string, JsonElement>? Config = null,
    bool StrictBranch = false,
    StackSource[]? Sources = null,
    string? Project = null,
    Dictionary<string, string>? Checkouts = null
);
