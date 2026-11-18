using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

public sealed record PlanOutput(OutputOwner Owner, JsonElement Content, JsonElement Inspect, short SchemaVersion, string? ContentHash);
