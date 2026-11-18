using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

public sealed record BuildOutput(OutputOwner Owner, JsonElement Content, JsonElement Inspect, short SchemaVersion, int? PlanVersion);
