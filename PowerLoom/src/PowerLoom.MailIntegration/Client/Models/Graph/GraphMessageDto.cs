namespace PowerLoom.MailIntegration.Client.Models.Graph;

public sealed record GraphMessageDto(string Id, DateTimeOffset? ReceivedDateTime, [property: System.Text.Json.Serialization.JsonPropertyName("@removed")] object? Removed);
