using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

// The journal row of a step: agent_commit_step.result. `ContentHash` is the hash of what the step carried, so a retry that
// arrives with other content is noticed; null in rows the runner's own journal wrote before this one.
public sealed record StoredStep(List<JsonElement> Results, List<string> Lines, string? ContentHash = null);
