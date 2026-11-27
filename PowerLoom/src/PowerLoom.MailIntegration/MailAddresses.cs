using MimeKit;

namespace PowerLoom.MailIntegration;

public static class MailAddresses
{
    // A plain name@domain, without a display name, angle brackets or a group: what is typed into an address field.
    public static bool IsBare(string address)
    {
        return MailboxAddress.TryParse(address, out var mailbox) && mailbox.Address == address && address.Contains('@');
    }
}
