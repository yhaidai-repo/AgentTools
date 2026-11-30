using System.Net;
using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.Senders;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.Api.Tests.Mail;

// The "send a test mail" of a mailbox: to the mailbox's own address only, and that needs no trusted address.
[Collection(PowerLoomCollection.Name)]
public sealed class MailTestMailTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Own = "me@mailbox.test";

    private readonly MailTestKit _kit = new(host);

    private FakeMailSender Sender => host.Host.Services.GetRequiredService<FakeMailSender>();

    public Task InitializeAsync() => ResetAsync();

    public Task DisposeAsync() => ResetAsync();

    [Fact]
    public async Task The_test_mail_goes_to_the_mailboxs_own_address_from_that_mailbox()
    {
        var mailbox = await ConnectSenderAsync();

        var check = await PostOkAsync(mailbox.Id);

        var mail = Assert.Single(Sender.Sent);

        Assert.True(check.Ok);
        Assert.Equal((Own, "PowerLoom test mail"), (mail.To, mail.Subject));
        Assert.Equal(mailbox.Id, Assert.Single(Sender.SentFrom).Id);
        Assert.Empty(mail.Files);
    }

    [Fact]
    public async Task The_test_mail_is_sent_although_the_own_address_is_not_trusted()
    {
        var mailbox = await ConnectSenderAsync();

        var check = await PostOkAsync(mailbox.Id);

        Assert.True(check.Ok);
        Assert.Equal(Own, Assert.Single(Sender.Sent).To);
    }

    [Fact]
    public async Task The_own_address_send_refuses_any_other_address_even_when_it_differs_only_by_domain()
    {
        var mailbox = await ConnectSenderAsync();

        var outcome = await SendToOwnAddressAsync(mailbox, "other@mailbox.test");

        Assert.False(outcome.Ok);
        Assert.Empty(Sender.Sent);
    }

    [Fact]
    public async Task The_own_address_send_ignores_the_case_of_the_address()
    {
        var mailbox = await ConnectSenderAsync();

        var outcome = await SendToOwnAddressAsync(mailbox, Own.ToUpperInvariant());

        Assert.True(outcome.Ok);
        Assert.Single(Sender.Sent);
    }

    [Fact]
    public async Task Any_other_mail_to_an_untrusted_address_is_still_refused()
    {
        var mailbox = await ConnectSenderAsync();

        var outcome = await Resolve<TrustedSends>().SendAsync(mailbox, new OutgoingMail(Own, "Hello", "Body"), CancellationToken.None);

        Assert.False(outcome.Ok);
        Assert.Empty(Sender.Sent);
    }

    [Fact]
    public async Task A_failed_send_is_an_answer_with_the_reason()
    {
        var mailbox = await ConnectSenderAsync();

        Sender.SendFailure = "SMTP refused the sign-in.";

        var check = await PostOkAsync(mailbox.Id);

        Assert.Equal(new MailServerCheck(false, "SMTP refused the sign-in."), check);
    }

    [Fact]
    public async Task A_mailbox_without_an_smtp_host_is_refused()
    {
        var (mailbox, _) = await _kit.ConnectAsync(MailboxKinds.Imap);

        var body = await RefusedAsync(mailbox.Id, HttpStatusCode.Conflict);

        Assert.Contains("can't send mail", body);
        Assert.Empty(Sender.Sent);
    }

    [Fact]
    public async Task An_account_that_is_not_a_mail_address_has_nowhere_to_send_to()
    {
        var mailbox = await ConnectSenderAsync();

        await _kit.ChangeMailboxAsync(mailbox.Id, change => change.Account = "me");

        var body = await RefusedAsync(mailbox.Id, HttpStatusCode.Conflict);

        Assert.Contains("isn't a mail address", body);
        Assert.Empty(Sender.Sent);
    }

    [Fact]
    public async Task An_unknown_mailbox_is_not_found()
    {
        await RefusedAsync("mbx-unknown", HttpStatusCode.NotFound);
    }

    private Task<Outcome<MailServerCheck>> SendToOwnAddressAsync(MailboxConnection mailbox, string to) =>
        Resolve<TrustedSends>().SendToOwnAddressAsync(mailbox, new OutgoingMail(to, "Hello", "Body"), CancellationToken.None);

    private T Resolve<T>() where T : notnull => host.Host.Services.CreateScope().ServiceProvider.GetRequiredService<T>();

    private async Task<MailboxConnection> ConnectSenderAsync()
    {
        var (mailbox, _) = await _kit.ConnectAsync(MailboxKinds.Imap);

        await _kit.ChangeMailboxAsync(mailbox.Id, change => change.SmtpHost = "smtp.mailbox.test");

        return mailbox;
    }

    private async Task<MailServerCheck> PostOkAsync(string id)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Url(PathOf(id));
            scenario.StatusCodeShouldBeOk();
        });

        return (await result.ReadAsJsonAsync<MailServerCheck>())!;
    }

    private async Task<string> RefusedAsync(string id, HttpStatusCode status)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Url(PathOf(id));
            scenario.StatusCodeShouldBe(status);
        });

        return await result.ReadAsTextAsync();
    }

    private static string PathOf(string id) => $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes/{id}/test-mail";

    private async Task ResetAsync()
    {
        Sender.Reset();
        await _kit.CleanAsync();
    }
}
