using PowerLoom.Contracts;

namespace PowerLoom.Features.Flows.Mail;

// Whether a mail matches a New mail flow's filter (plan AD): the sender is an address (the whole address, case-insensitive) or a domain
// (the sender's domain is that domain or a subdomain of it), the subject contains the text (case-insensitive). Both, when set, must
// match, and a filter that requires DMARC pass needs the verdict `pass`; an empty filter matches nothing, so a flow never fires for every mail by accident.
public static class MailFilterMatcher
{
    public static bool Matches(MailTriggerFilter filter, string senderAddress, string subject, string dmarc)
    {
        if (filter.IsEmpty)
            return false;

        return SenderMatches(filter.Sender, senderAddress) && SubjectMatches(filter.Subject, subject) && DmarcMatches(filter, dmarc);
    }

    private static bool DmarcMatches(MailTriggerFilter filter, string dmarc) => filter.RequireDmarcPass != true || dmarc == "pass";

    private static bool SenderMatches(string? wanted, string senderAddress)
    {
        if (string.IsNullOrWhiteSpace(wanted))
            return true;

        var sender = senderAddress.Trim().ToLowerInvariant();
        var rule = wanted.Trim().ToLowerInvariant();

        return rule.Contains('@') && !rule.StartsWith('@') ? sender == rule : DomainMatches(rule.TrimStart('@'), sender);
    }

    private static bool DomainMatches(string domain, string sender)
    {
        var senderDomain = sender[(sender.LastIndexOf('@') + 1)..];

        return senderDomain == domain || senderDomain.EndsWith($".{domain}", StringComparison.Ordinal);
    }

    private static bool SubjectMatches(string? wanted, string subject)
    {
        return string.IsNullOrWhiteSpace(wanted) || subject.Contains(wanted.Trim(), StringComparison.OrdinalIgnoreCase);
    }
}
