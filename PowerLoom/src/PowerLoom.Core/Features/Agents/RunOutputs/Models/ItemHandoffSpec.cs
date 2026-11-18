using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

// The hand-off recorded with the item once it is written: sent by `FromTaskId`'s run, to the item (or the one it joined).
public sealed record ItemHandoffSpec(string FromTaskId, string FromAgent, string ToKind, string Intent, string Gate, string Body, JsonElement Refs);
