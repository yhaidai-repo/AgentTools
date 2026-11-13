namespace PowerLoom.MailIntegration.Client.Models.Graph;

// A message with its PidTagMessageSize extended property, the only place Graph gives a mail's size.
public sealed record GraphSizeDto(string Id, List<GraphExtendedPropertyDto>? SingleValueExtendedProperties);
