namespace PowerLoom.Contracts;

// The filter of a flow whose trigger is New mail (the flow's trigger setting): `Sender` is an address (name@example.com) or a
// domain (example.com, which also matches its subdomains), `Subject` is a case-insensitive "contains". Both, when set, must match.
// `RequireDmarcPass`: the mail also needs the receiving server's DMARC verdict `pass` (a spoofed From address fails it).
public sealed record MailTriggerFilter(string? Sender = null, string? Subject = null, bool? RequireDmarcPass = null)
{
    public bool IsEmpty => string.IsNullOrWhiteSpace(Sender) && string.IsNullOrWhiteSpace(Subject);
}
