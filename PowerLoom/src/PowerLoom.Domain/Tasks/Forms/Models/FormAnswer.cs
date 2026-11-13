using System.Text.Json.Nodes;

namespace PowerLoom.Domain.Tasks.Forms.Models;

// A person's answer to a form as stored in `data.answer`: `Values` is {fieldId: value} (only fields that have a value),
// `Comment` the optional free text every form keeps.
public sealed record FormAnswer(JsonObject Values, string? Comment, string By, DateTime At);
