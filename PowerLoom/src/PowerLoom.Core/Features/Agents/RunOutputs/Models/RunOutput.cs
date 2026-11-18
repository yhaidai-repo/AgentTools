using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

public sealed record RunOutput(string Kind, JsonElement Payload);
