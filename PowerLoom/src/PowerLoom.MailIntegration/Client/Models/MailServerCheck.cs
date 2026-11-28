using System.Text.Json.Serialization;

namespace PowerLoom.MailIntegration.Client.Models;

// What one attempt against a mail server came to, in words the page shows.
public sealed record MailServerCheck(bool Ok, string Detail)
{
    // A send that failed after the message was on its way, with no refusal from the server: the server may have taken it.
    [JsonIgnore]
    public bool MayHaveBeenSent { get; init; }
}
