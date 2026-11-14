using System.Text.Json;

namespace PowerLoom.Features.Pbis.Notes.Models;

// An item as its note shows it. `Resolution`: the person's answer (question) or outcome note (human task).
// `Attachments`: how the note refers to the uploads that came with the answer (a vault link, or a line for a file not copied there).
public sealed record ItemNote(
    string Id,
    string Kind,
    int AdoId,
    string? ParentId,
    string Title,
    string Status,
    string Assignee,
    string? Body,
    JsonElement? Data,
    string? Resolution,
    IReadOnlyList<string> Attachments,
    long? RunId,
    DateTime Created,
    DateTime Updated);
