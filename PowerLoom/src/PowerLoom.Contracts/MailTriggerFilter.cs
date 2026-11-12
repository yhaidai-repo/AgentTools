using System.Text.Json.Serialization;

namespace PowerLoom.Contracts;

// The filter of a flow whose trigger is New mail (the flow's trigger setting): `Sender` is an address (name@example.com) or a
// domain (example.com, which also matches its subdomains), `Subject` is a case-insensitive "contains". Both, when set, must match.
// `RequireDmarcPass`: the mail also needs the receiving server's DMARC verdict `pass` (a spoofed From address fails it).
// `Mailbox`: the id of the one mailbox to read from; empty = any mailbox. It narrows the filter but is no condition of its own (IsEmpty).
public sealed record MailTriggerFilter(string? Sender = null, string? Subject = null, bool? RequireDmarcPass = null, string? Mailbox = null)
{
    [JsonIgnore]
    public bool IsEmpty => string.IsNullOrWhiteSpace(Sender) && string.IsNullOrWhiteSpace(Subject);
}
