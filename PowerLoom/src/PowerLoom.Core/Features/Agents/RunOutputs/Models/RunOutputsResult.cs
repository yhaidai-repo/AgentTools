using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

// What each output answered (in order) and the lines the step added to the run's outputs; `Replayed` when the journal
// already held the step.
public sealed record RunOutputsResult(bool Replayed, List<JsonElement> Results, List<string> Lines);
