using System.Text.Json;

namespace PowerLoom.Features.Flows.Coordinator.Models;

// The Coordinator's answer to one open item of its execution: the action (CoordinatorActions), why (kept in the decision log), and for an
// answer the text (`Answer`, the comment of an item with a form) and the form's answers ({fieldId: value}).
public sealed record CoordinatorResolveRequest(string ItemId, string Action, string Why, string? Answer = null, Dictionary<string, JsonElement>? Answers = null);
