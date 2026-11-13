using System.Text.Json.Serialization;

namespace PowerLoom.MailIntegration.Client.Models.Graph;

// A page of a folder's message delta: the messages, and either the link to the next page or, after the last page, the delta link to keep.
public sealed record GraphMessagesDto(List<GraphMessageDto>? Value, [property: JsonPropertyName("@odata.nextLink")] string? NextLink, [property: JsonPropertyName("@odata.deltaLink")] string? DeltaLink);
