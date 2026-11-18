using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

// A refinement version of a PBI: PowerLoom numbers it. The lists are JSON as the refinement stores them; `Details` is Better
// Refinement's full result (null for the earlier ones).
public sealed record RefinementOutput(int PbiId, string Summary, JsonElement ScopeIn, JsonElement ScopeOut, JsonElement AcGaps, JsonElement Dependencies, JsonElement Repos, JsonElement Assumptions, JsonElement RelevantDocs, JsonElement DocsRead, JsonElement Skills, JsonElement? Details);
