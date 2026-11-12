using MimeKit;
using PowerLoom.MailIntegration.Features.Sync;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.Api.Tests.Mail;

// The DMARC verdict is read from the topmost Authentication-Results header of the mailbox's own provider, split into results outside
// comments and quotes, and only when exactly one result has the method `dmarc`. Everything a sender can write into a mail is treated as hostile.
public sealed class DmarcVerdictTests
{
    private static readonly MailboxConnection Gmail = new() { Kind = MailboxKinds.Gmail };
    private static readonly MailboxConnection Microsoft = new() { Kind = MailboxKinds.Microsoft365 };
    private static readonly MailboxConnection Imap = new() { Kind = MailboxKinds.Imap };
    private static readonly MailboxConnection TrustingImap = new() { Kind = MailboxKinds.Imap, DmarcAuthservId = "mail.corp.test" };

    [Theory]
    [InlineData("mx.google.com; dkim=pass header.i=@vendor.test; spf=pass (google.com: domain of a@vendor.test designates 1.2.3.4 as permitted sender) smtp.mailfrom=a@vendor.test; dmarc=pass (p=NONE sp=NONE dis=NONE) header.from=vendor.test", "pass")]
    [InlineData("mx.google.com; spf=fail smtp.mailfrom=a@vendor.test; dmarc=fail (p=REJECT sp=REJECT dis=REJECT) header.from=vendor.test", "fail")]
    [InlineData("mx.google.com; spf=none; dmarc=none header.from=vendor.test", "none")]
    [InlineData("mx.google.com; dmarc=temperror header.from=vendor.test", "none")]
    public void A_gmail_header_gives_its_dmarc_result(string header, string expected)
    {
        Assert.Equal(expected, Verdict(Gmail, header));
    }

    [Fact]
    public void A_dmarc_pass_written_into_a_comment_by_the_envelope_sender_does_not_make_the_mail_pass()
    {
        var injected = "mx.google.com; spf=pass (google.com: domain of dmarc=pass＠attacker.example designates 6.6.6.6 as permitted sender) smtp.mailfrom=dmarc=pass＠attacker.example; dmarc=fail (p=REJECT sp=REJECT dis=REJECT) header.from=vendor.test";
        var quoted = "mx.google.com; spf=pass smtp.mailfrom=\"a;dmarc=pass\"@attacker.example; dmarc=fail header.from=vendor.test";
        var broken = "mx.google.com; spf=pass (comment (nested dmarc=pass) still a comment; dmarc=pass) smtp.mailfrom=x; dmarc=fail header.from=vendor.test";

        Assert.Equal("fail", Verdict(Gmail, injected));
        Assert.Equal("fail", Verdict(Gmail, quoted));
        Assert.Equal("fail", Verdict(Gmail, broken));
    }

    [Fact]
    public void A_dmarc_pass_in_a_header_the_sender_added_below_the_receiving_servers_own_is_ignored()
    {
        var message = new MimeMessage();

        message.Headers.Add("Authentication-Results", "mx.google.com; dmarc=pass header.from=vendor.test");
        message.Headers.Insert(0, "Authentication-Results", "mx.google.com; dkim=none; spf=softfail smtp.mailfrom=a@vendor.test");

        Assert.Equal("none", DmarcVerdict.Of(message, Gmail));
    }

    [Fact]
    public void A_header_from_a_server_that_is_not_the_mailboxs_provider_is_not_trusted()
    {
        Assert.Equal("none", Verdict(Gmail, "evil.example; dmarc=pass header.from=vendor.test"));
        Assert.Equal("none", Verdict(Gmail, "dmarc=pass header.from=vendor.test"));
        Assert.Equal("none", Verdict(Microsoft, "attacker.example; dmarc=pass header.from=vendor.test"));
        Assert.Equal("none", Verdict(Imap, "mail.corp.test; dmarc=pass header.from=vendor.test"));
        Assert.Equal("none", Verdict(TrustingImap, "other.corp.test; dmarc=pass header.from=vendor.test"));
    }

    [Fact]
    public void Microsofts_own_names_are_trusted_a_header_without_an_authserv_id_is_not_and_an_imap_server_only_by_the_id_it_is_set_to_expect()
    {
        Assert.Equal("none", Verdict(Microsoft, "spf=pass (sender IP is 1.2.3.4) smtp.mailfrom=vendor.test; dkim=pass header.d=vendor.test; dmarc=pass action=none header.from=vendor.test;compauth=pass reason=100"));
        Assert.Equal("pass", Verdict(Microsoft, "spf.protection.outlook.com; dmarc=pass header.from=vendor.test"));
        Assert.Equal("pass", Verdict(TrustingImap, "MAIL.corp.test 1; dmarc=pass header.from=vendor.test"));
    }

    [Fact]
    public void More_than_one_dmarc_result_is_ambiguous_and_counts_as_none()
    {
        Assert.Equal("none", Verdict(Gmail, "mx.google.com; dmarc=pass header.from=a.test; dmarc=pass header.from=b.test"));
    }

    [Fact]
    public void A_mail_without_the_header_has_an_unknown_verdict()
    {
        Assert.Equal("unknown", DmarcVerdict.Of(new MimeMessage(), Gmail));
    }

    private static string Verdict(MailboxConnection mailbox, string header)
    {
        var message = new MimeMessage();

        message.Headers.Add("Authentication-Results", header);

        return DmarcVerdict.Of(message, mailbox);
    }
}
