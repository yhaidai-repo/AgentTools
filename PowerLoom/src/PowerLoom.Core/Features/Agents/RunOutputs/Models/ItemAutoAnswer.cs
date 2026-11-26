using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

// An item of an Auto run answered with its suggested default (a question, or the review that gates what follows): what the answer adds
// to the item's data, and the resolution of an item without a form.
public sealed record ItemAutoAnswer(string Resolution, JsonElement Data);
