using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

public sealed record ReviewSummaryVariant(string SummaryMd, JsonElement Details);
