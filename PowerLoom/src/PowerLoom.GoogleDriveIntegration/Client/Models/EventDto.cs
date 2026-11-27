using System.Text.Json.Serialization;

namespace PowerLoom.GoogleDriveIntegration.Client.Models;

// Google's event, read and written; a written one has no id.
public sealed record EventDto([property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Id, string? Summary, EventTimeDto? Start, EventTimeDto? End, string? Transparency, ExtendedPropertiesDto? ExtendedProperties);
