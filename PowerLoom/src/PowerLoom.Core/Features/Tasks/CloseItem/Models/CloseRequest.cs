using System.Text.Json;
using PowerLoom.Domain.Tasks.Models;

namespace PowerLoom.Features.Tasks.CloseItem.Models;

// The person's answer (question, finding) or outcome (human task). `DryRun` only checks whether the item can be closed
// this way: the web asks before it stores the uploads, so a refused request leaves none behind. An item with an answer form
// takes `Answers` ({fieldId: value}); its comment is `Resolution`.
public sealed record CloseRequest(int? AdoId, CloseDecision Decision, string? Resolution, bool HasAttachment, bool DryRun = false, Dictionary<string, JsonElement>? Answers = null);
