using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

// A question on Auto, answered with its safe recommendation: what the answer adds to the item's data and its resolution text.
public sealed record ItemAutoAnswer(string Resolution, JsonElement Data);
