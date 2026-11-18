using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

// The user's "Submit to vault" on a finding, with their edits to what the tech-writer drafted. `Context` is the record work context the chat adds.
public sealed record FindingSubmitOutput(
    string ItemId,
    int? AdoId,
    string Type,
    string Project,
    string? Title,
    string? Text,
    string? Impact,
    string? Action,
    List<string> Evidence,
    List<string> Default,
    List<string> Options,
    JsonElement? Context);
