using System.Text.Json.Nodes;

namespace PowerLoom.Domain.Tasks.Forms.Models;

// One control of an answer form. `Options` are the choices of a choice kind (empty for the others); `Default` is the value
// used when the field is left out of an answer (a string, a list of strings, a flag or a number, by kind).
public sealed record FormField(string Id, string Label, string Kind, IReadOnlyList<string> Options, bool Required, JsonNode? Default);
