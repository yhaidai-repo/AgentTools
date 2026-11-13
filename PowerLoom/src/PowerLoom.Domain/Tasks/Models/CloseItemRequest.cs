using System.Text.Json;

namespace PowerLoom.Domain.Tasks.Models;

// A person closing a question, finding or human task; `HasAttachment` when files came with the answer. An item with an
// answer form takes `Answers` ({fieldId: value}) and its comment as `Resolution`; any other item takes `Resolution` as the answer.
public sealed record CloseItemRequest(string ItemId, int? AdoId, CloseDecision Decision, string? Resolution, bool HasAttachment, IReadOnlyDictionary<string, JsonElement>? Answers = null);
