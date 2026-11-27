using System.Net;
using System.Text;
using Alba;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using MimeKit;
using PowerLoom.MailIntegration.Features.Trusted;
using PowerLoom.MailIntegration.Features.Trusted.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Mail;

[Collection(PowerLoomCollection.Name)]
public sealed class TrustedAddressesTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string TrustedPath = "/api/mail/trusted";
    private const string ReportAddress = "reports@author.example";
    private const string Friend = "friend@example.com";
    private const string Receiver = "mx.google.com";

    private static readonly MailboxConnection Gmail = new() { Kind = MailboxKinds.Gmail };

    public Task InitializeAsync() => ResetAsync();

    public Task DisposeAsync() => ResetAsync();

    [Fact]
    public async Task Without_a_saved_list_nothing_is_trusted_and_no_report_address_is_set()
    {
        var summary = await host.Host.GetAsJson<TrustedAddressesSummary>(TrustedPath);

        Assert.Empty(summary!.Addresses);
        Assert.Null(summary.ReportAddress);
    }

    [Fact]
    public async Task A_saved_list_keeps_each_address_once_lower_cased_and_skips_blank_lines()
    {
        var request = new SaveTrustedAddressesRequest(["Friend@Example.com", " friend@example.com ", "", "colleague@example.org"]);

        var saved = await host.Host.PutJson(request, TrustedPath).Receive<TrustedAddressesSummary>();
        var read = await host.Host.GetAsJson<TrustedAddressesSummary>(TrustedPath);

        Assert.Equal([Friend, "colleague@example.org"], saved!.Addresses);
        Assert.Equal(saved.Addresses, read!.Addresses);
    }

    [Fact]
    public async Task Saving_no_addresses_clears_the_list()
    {
        await host.Host.PutJson(new SaveTrustedAddressesRequest([Friend]), TrustedPath).Receive<TrustedAddressesSummary>();

        var cleared = await host.Host.PutJson(new SaveTrustedAddressesRequest(null), TrustedPath).Receive<TrustedAddressesSummary>();

        Assert.Empty(cleared!.Addresses);
    }

    [Theory]
    [InlineData("not-an-address")]
    [InlineData("example.com")]
    [InlineData("Friend <friend@example.com>")]
    public async Task An_entry_that_is_not_a_bare_address_is_refused(string entry)
    {
        var refused = await RefusedAsync(new SaveTrustedAddressesRequest([Friend, entry]));

        Assert.Contains($"{entry} isn't a mail address", refused);
        Assert.Empty(await ListAsync());
    }

    [Fact]
    public async Task More_than_200_addresses_are_refused()
    {
        var addresses = Enumerable.Range(1, TrustedAddresses.MaxAddresses + 1).Select(number => $"person{number}@example.com").ToList();

        var refused = await RefusedAsync(new SaveTrustedAddressesRequest(addresses));

        Assert.Contains("At most 200 trusted addresses", refused);
    }

    [Fact]
    public async Task Exactly_200_addresses_are_saved()
    {
        var addresses = Enumerable.Range(1, TrustedAddresses.MaxAddresses).Select(number => $"person{number}@example.com").ToList();

        var saved = await host.Host.PutJson(new SaveTrustedAddressesRequest(addresses), TrustedPath).Receive<TrustedAddressesSummary>();

        Assert.Equal(TrustedAddresses.MaxAddresses, saved!.Addresses.Count);
    }

    [Fact]
    public async Task The_report_address_is_shown_and_always_trusted_for_sending()
    {
        var summary = await WithTrustedAsync(trusted => trusted.SummaryAsync(CancellationToken.None));
        var maySend = await WithTrustedAsync(trusted => trusted.MaySendToAsync("Reports@Author.example", CancellationToken.None));

        Assert.Equal(ReportAddress, summary.ReportAddress);
        Assert.True(maySend);
    }

    [Fact]
    public async Task A_listed_address_may_be_sent_to_whatever_its_case_and_another_may_not()
    {
        await SaveAsync(Friend);

        var listed = await WithTrustedAsync(trusted => trusted.MaySendToAsync(" FRIEND@example.com", CancellationToken.None));
        var other = await WithTrustedAsync(trusted => trusted.MaySendToAsync("stranger@example.com", CancellationToken.None));

        Assert.True(listed);
        Assert.False(other);
    }

    [Fact]
    public async Task Without_a_report_address_an_empty_address_is_not_trusted()
    {
        var maySend = await WithTrustedAsync(trusted => trusted.MaySendToAsync("", CancellationToken.None), reportAddress: "");

        Assert.False(maySend);
    }

    [Fact]
    public async Task A_trusted_sender_with_dmarc_pass_is_trusted()
    {
        await SaveAsync(Friend);

        var trust = await CheckAsync(MailFrom(Friend, $"{Receiver}; dkim=pass header.i=@relay.example header.d=relay.example; spf=pass smtp.mailfrom=example.com; dmarc=pass (p=NONE) header.from=example.com"));

        Assert.True(trust.Trusted, trust.Reason);
        Assert.Equal(Friend, trust.Sender);
    }

    [Fact]
    public async Task A_trusted_sender_with_an_aligned_dkim_pass_is_trusted()
    {
        await SaveAsync(Friend);

        var trust = await CheckAsync(MailFrom(Friend, $"{Receiver};\r\n dkim=pass (signature was verified) header.d=example.com;\r\n spf=neutral smtp.mailfrom=example.com"));

        Assert.True(trust.Trusted, trust.Reason);
    }

    // Gmail names the DKIM signing domain only in header.i, without header.d.
    [Theory]
    [InlineData("@example.com", true)]
    [InlineData("friend@Example.com", true)]
    [InlineData("@other.example", false)]
    [InlineData("@mail.example.com", false)]
    public async Task A_dkim_pass_counts_when_the_domain_of_header_i_is_the_from_domain(string identity, bool trusted)
    {
        await SaveAsync(Friend);

        var trust = await CheckAsync(MailFrom(Friend, $"{Receiver};\r\n dkim=pass header.i={identity} header.s=selector header.b=abc123;\r\n spf=neutral smtp.mailfrom=example.com"));

        Assert.Equal(trusted, trust.Trusted);
    }

    [Fact]
    public async Task A_dkim_pass_for_another_domain_is_refused()
    {
        await SaveAsync(Friend);

        var trust = await CheckAsync(MailFrom(Friend, $"{Receiver}; dkim=pass header.d=bulk-sender.example; dmarc=fail header.from=example.com"));

        Assert.False(trust.Trusted);
        Assert.Contains("Neither DMARC nor a DKIM signature of example.com passed", trust.Reason);
    }

    [Fact]
    public async Task An_spf_pass_alone_is_refused()
    {
        await SaveAsync(Friend);

        var trust = await CheckAsync(MailFrom(Friend, $"{Receiver}; spf=pass smtp.mailfrom=example.com; dkim=none; dmarc=none header.from=example.com"));

        Assert.False(trust.Trusted);
    }

    [Fact]
    public async Task An_untrusted_sender_is_refused_even_with_dmarc_pass()
    {
        await SaveAsync(Friend);

        var trust = await CheckAsync(MailFrom("stranger@example.com", $"{Receiver}; dmarc=pass header.from=example.com"));

        Assert.False(trust.Trusted);
        Assert.Equal("stranger@example.com isn't a trusted address.", trust.Reason);
    }

    [Fact]
    public async Task The_report_address_is_a_trusted_sender()
    {
        var trust = await CheckAsync(MailFrom(ReportAddress, $"{Receiver}; dmarc=pass header.from=author.example"));

        Assert.True(trust.Trusted, trust.Reason);
    }

    [Fact]
    public async Task A_forged_passing_header_below_the_receiver_s_failing_one_is_refused()
    {
        await SaveAsync(Friend);

        var trust = await CheckAsync(MailFrom(Friend, $"{Receiver}; dkim=fail header.d=example.com; dmarc=fail header.from=example.com", "forged.example; dkim=pass header.d=example.com; dmarc=pass header.from=example.com"));

        Assert.False(trust.Trusted);
    }

    [Fact]
    public async Task A_mail_without_an_authentication_results_header_is_refused()
    {
        await SaveAsync(Friend);

        var trust = await CheckAsync(MailFrom(Friend));

        Assert.False(trust.Trusted);
        Assert.Contains("no Authentication-Results header", trust.Reason);
    }

    [Fact]
    public async Task A_mail_from_two_mailboxes_is_refused()
    {
        await SaveAsync(Friend, "colleague@example.com");

        var trust = await CheckAsync(MailFrom($"{Friend}, colleague@example.com", $"{Receiver}; dmarc=pass header.from=example.com"));

        Assert.False(trust.Trusted);
        Assert.Equal("The From header must hold exactly one address.", trust.Reason);
    }

    [Fact]
    public async Task A_passing_header_from_a_server_that_is_not_the_mailboxs_provider_is_refused()
    {
        await SaveAsync(Friend);

        var trust = await CheckAsync(MailFrom(Friend, "mx.receiver.example; dkim=pass header.d=example.com; dmarc=pass header.from=example.com"));

        Assert.False(trust.Trusted);
        Assert.Contains("not written by the mailbox's provider", trust.Reason);
    }

    [Fact]
    public async Task An_imap_mailbox_trusts_only_the_authserv_id_it_is_set_to_expect()
    {
        var header = "mail.corp.test; dmarc=pass header.from=example.com";

        await SaveAsync(Friend);

        var expected = await CheckAsync(MailFrom(Friend, header), new MailboxConnection { Kind = MailboxKinds.Imap, DmarcAuthservId = "mail.corp.test" });
        var unset = await CheckAsync(MailFrom(Friend, header), new MailboxConnection { Kind = MailboxKinds.Imap });

        Assert.True(expected.Trusted, expected.Reason);
        Assert.False(unset.Trusted);
    }

    [Fact]
    public async Task A_dmarc_pass_for_another_from_domain_is_refused()
    {
        await SaveAsync(Friend);

        var trust = await CheckAsync(MailFrom(Friend, $"{Receiver}; dmarc=pass header.from=other.example"));

        Assert.False(trust.Trusted);
    }

    [Theory]
    [InlineData("dkim=pass header.d=other.example header.d=example.com")]
    [InlineData("dkim=pass header.i=@other.example header.i=@example.com")]
    [InlineData("dkim=pass reason=\"looks fine header.d=example.com\" header.d=other.example")]
    [InlineData("dkim=pass (header.d=example.com) header.d=other.example")]
    [InlineData("dkim=fail header.d=example.com")]
    [InlineData("spf=pass smtp.mailfrom=example.com header.d=example.com")]
    public async Task A_dkim_result_that_names_the_domain_only_ambiguously_or_without_passing_is_refused(string result)
    {
        await SaveAsync(Friend);

        var trust = await CheckAsync(MailFrom(Friend, $"{Receiver}; {result}"));

        Assert.False(trust.Trusted, trust.Reason);
    }

    [Fact]
    public async Task One_aligned_dkim_pass_among_several_signatures_is_enough()
    {
        await SaveAsync(Friend);

        var trust = await CheckAsync(MailFrom(Friend, $"{Receiver}; dkim=pass header.d=esp.example; dkim=pass header.d=Example.com; dmarc=none header.from=example.com"));

        Assert.True(trust.Trusted, trust.Reason);
        Assert.Contains("a DKIM signature of example.com passed", trust.Reason);
    }

    private static MimeMessage MailFrom(string from, params string[] authenticationResults)
    {
        var headers = string.Concat(authenticationResults.Select(header => $"Authentication-Results: {header}\r\n"));
        var raw = $"{headers}From: {from}\r\nTo: me@example.net\r\nSubject: Hello\r\n\r\nBody\r\n";

        return MimeMessage.Load(new MemoryStream(Encoding.ASCII.GetBytes(raw)));
    }

    private Task<InboundTrust> CheckAsync(MimeMessage message, MailboxConnection? mailbox = null) => WithTrustedAsync(trusted => trusted.CheckInboundAsync(message, mailbox ?? Gmail, CancellationToken.None));

    private Task SaveAsync(params string[] addresses) => WithTrustedAsync(trusted => trusted.SaveAsync(new SaveTrustedAddressesRequest(addresses), CancellationToken.None));

    private Task<IReadOnlyList<string>> ListAsync() => WithTrustedAsync(trusted => trusted.ListAsync(CancellationToken.None));

    private async Task<string> RefusedAsync(SaveTrustedAddressesRequest request)
    {
        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(request).ToUrl(TrustedPath);
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        return await refused.ReadAsTextAsync();
    }

    // The test host has no report address in its configuration, so the service is built here with one.
    private async Task<T> WithTrustedAsync<T>(Func<TrustedAddresses, Task<T>> action, string reportAddress = ReportAddress)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var trusted = new TrustedAddresses(db, Options.Create(new ReportAddressOptions { Address = reportAddress }));

        return await action(trusted);
    }

    private async Task ResetAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await GlobalSettings.DeleteAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), TrustedAddressesSetting.Key, CancellationToken.None);
    }
}
