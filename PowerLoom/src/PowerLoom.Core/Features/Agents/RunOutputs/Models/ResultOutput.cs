using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

public sealed record ResultOutput(string? TaskId, int? PbiId, string Agent, string Status, string Body, JsonElement? Data, JsonElement? Evidence);
