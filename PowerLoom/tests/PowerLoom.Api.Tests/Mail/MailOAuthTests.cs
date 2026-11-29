using System.Net;
using Alba;
using System.Text;
using System.Text.Json;
using System.Web;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using PowerLoom.GoogleDriveIntegration.Settings;
using PowerLoom.Infrastructure.OAuth;
using PowerLoom.MailIntegration;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Features.Connection;
using PowerLoom.MailIntegration.Features.Connection.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.Api.Tests.Mail;

// Gmail and Microsoft 365 sign-in (plan AD): the authorise URL (read-only scope, PKCE), the callback that trades the code, and the
// refresh of the access token (cached, and a rotated refresh token kept). The providers' endpoints are scripted; no network.
[Collection(PowerLoomCollection.Name)]
public sealed class MailOAuthTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string TokenUrlGoogle = "https://oauth2.googleapis.com/token";
    private const string GmailRedirect = "http://127.0.0.1:3130/settings/mail/callback";
    private const string TokenUrlMicrosoft = "https://login.microsoftonline.com/contoso.test/oauth2/v2.0/token";

    private readonly ManualTime _time = new(new DateTimeOffset(2026, 11, 12, 10, 0, 0, TimeSpan.Zero));

    public Task InitializeAsync() => ResetAsync();

    public Task DisposeAsync() => ResetAsync();

    [Fact]
    public async Task The_authorise_url_asks_gmail_for_the_read_only_scope_with_pkce_and_offline_access_for_the_google_accounts_client()
    {
        var settings = await SeedAsync(MailboxKinds.Gmail);
        var signIn = SignIn(new FakeMailHttp());

        var started = await signIn.AuthorizeAsync(PowerLoomHost.Vault, settings.Mailboxes[0].Id, GmailRedirect, CancellationToken.None);
        var url = new Uri(started.Value!.Url);
        var query = HttpUtility.ParseQueryString(url.Query);

        Assert.True(started.Ok);
        Assert.Equal(("accounts.google.com", "google-id"), (url.Host, query["client_id"]));
        Assert.Equal("openid email https://www.googleapis.com/auth/gmail.readonly", query["scope"]);
        Assert.DoesNotContain("gmail.modify", query["scope"]);
        Assert.Equal(("S256", "offline", "consent", "code"), (query["code_challenge_method"], query["access_type"], query["prompt"], query["response_type"]));
        Assert.Equal((GmailRedirect, GmailRedirect), (query["redirect_uri"], started.Value.RedirectUri));
        var pending = Assert.Single((await ReadAsync()).Pending);

        Assert.Equal(query["state"], pending.State);
    }

    [Fact]
    public async Task The_authorise_url_asks_graph_for_the_read_only_mail_scope_in_the_apps_tenant()
    {
        var settings = await SeedAsync(MailboxKinds.Microsoft365);
        var started = await SignIn(new FakeMailHttp()).AuthorizeAsync(PowerLoomHost.Vault, settings.Mailboxes[0].Id, null, CancellationToken.None);
        var url = new Uri(started.Value!.Url);
        var query = HttpUtility.ParseQueryString(url.Query);

        Assert.Equal(("login.microsoftonline.com", "/contoso.test/oauth2/v2.0/authorize"), (url.Host, url.AbsolutePath));
        Assert.Equal("openid email offline_access Mail.Read", query["scope"]);
        Assert.Equal(("https://powerloom.test/api/mail/oauth/callback", "query"), (query["redirect_uri"], query["response_mode"]));
    }

    [Fact]
    public async Task A_sign_in_that_cannot_start_says_why()
    {
        var withoutClient = await SeedAsync(MailboxKinds.Gmail);

        await SaveGoogleClientAsync("", "");

        var noClient = await SignIn(new FakeMailHttp()).AuthorizeAsync(PowerLoomHost.Vault, withoutClient.Mailboxes[0].Id, GmailRedirect, CancellationToken.None);
        var gmail = await SeedAsync(MailboxKinds.Gmail);
        var noPageAddress = await SignIn(new FakeMailHttp()).AuthorizeAsync(PowerLoomHost.Vault, gmail.Mailboxes[0].Id, null, CancellationToken.None);
        var notAnAddress = await SignIn(new FakeMailHttp()).AuthorizeAsync(PowerLoomHost.Vault, gmail.Mailboxes[0].Id, "javascript:alert(1)", CancellationToken.None);
        var microsoft = await SeedAsync(MailboxKinds.Microsoft365);
        var noAddress = await SignIn(new FakeMailHttp(), baseUrl: "").AuthorizeAsync(PowerLoomHost.Vault, microsoft.Mailboxes[0].Id, null, CancellationToken.None);
        var imap = await SeedAsync(MailboxKinds.Imap);
        var notOAuth = await SignIn(new FakeMailHttp()).AuthorizeAsync(PowerLoomHost.Vault, imap.Mailboxes[0].Id, null, CancellationToken.None);

        Assert.Contains("Set up the Google account first", noClient.Problem!.Detail);
        Assert.Contains("opened on this PC", noPageAddress.Problem!.Detail);
        Assert.Contains("opened on this PC", notAnAddress.Problem!.Detail);
        Assert.Contains("Mail:PublicBaseUrl", noAddress.Problem!.Detail);
        Assert.Contains("app password", notOAuth.Problem!.Detail);
    }

    [Fact]
    public async Task The_callback_trades_the_code_with_the_verifier_and_keeps_the_refresh_token_and_the_account_without_showing_them()
    {
        var settings = await SeedAsync(MailboxKinds.Gmail);
        var http = new FakeMailHttp().Route(TokenUrlGoogle, (_, _) => (HttpStatusCode.OK, $$"""{"access_token":"a1","refresh_token":"refresh-1","expires_in":3600,"id_token":"{{IdToken("pat@gmail.test")}}"}"""));
        var signIn = SignIn(http);
        var started = await signIn.AuthorizeAsync(PowerLoomHost.Vault, settings.Mailboxes[0].Id, GmailRedirect, CancellationToken.None);
        var state = HttpUtility.ParseQueryString(new Uri(started.Value!.Url).Query)["state"];
        var pending = Assert.Single((await ReadAsync()).Pending);

        var completed = await signIn.CompleteAsync(state, "the-code", null, CancellationToken.None);
        var form = HttpUtility.ParseQueryString(Assert.Single(http.Requests).Body);
        var saved = await ReadAsync();

        Assert.Equal(("gmail box", true), (completed.Value, completed.Ok));
        Assert.Equal(("authorization_code", "the-code", pending.Verifier, GmailRedirect), (form["grant_type"], form["code"], form["code_verifier"], form["redirect_uri"]));
        Assert.Equal(("google-id", "google-secret"), (form["client_id"], form["client_secret"]));
        Assert.Equal(("refresh-1", "pat@gmail.test"), (saved.Mailboxes[0].RefreshToken, saved.Mailboxes[0].Account));
        Assert.Empty(saved.Pending);

        var summary = await host.Host.Services.CreateScope().ServiceProvider.GetRequiredService<MailConnection>().SummaryAsync(PowerLoomHost.Vault, CancellationToken.None);

        Assert.DoesNotContain("refresh-1", JsonSerializer.Serialize(summary));
        Assert.DoesNotContain("google-secret", JsonSerializer.Serialize(summary));
        Assert.True(summary.Mailboxes[0].IsConnected);
    }

    [Fact]
    public async Task A_sign_in_is_single_use_the_second_callback_with_the_same_state_is_refused_without_trading_a_code()
    {
        var settings = await SeedAsync(MailboxKinds.Gmail);
        var http = new FakeMailHttp().Route(TokenUrlGoogle, (_, _) => (HttpStatusCode.OK, $$"""{"access_token":"a1","refresh_token":"refresh-1","expires_in":3600,"id_token":"{{IdToken("pat@gmail.test")}}"}"""));
        var signIn = SignIn(http);
        var started = await signIn.AuthorizeAsync(PowerLoomHost.Vault, settings.Mailboxes[0].Id, GmailRedirect, CancellationToken.None);
        var state = HttpUtility.ParseQueryString(new Uri(started.Value!.Url).Query)["state"];

        var first = await signIn.CompleteAsync(state, "code", null, CancellationToken.None);
        var second = await signIn.CompleteAsync(state, "code", null, CancellationToken.None);

        Assert.True(first.Ok);
        Assert.Contains("used already", second.Problem!.Detail);
        Assert.Single(http.Requests);
    }

    [Fact]
    public async Task Two_sign_ins_started_at_once_both_survive()
    {
        var settings = await SeedAsync(MailboxKinds.Gmail);

        settings.Mailboxes.Add(new MailboxConnection { Id = "mbx-second", Name = "second", Kind = MailboxKinds.Gmail, RefreshToken = "x" });
        await SaveAsync(settings);

        var both = await Task.WhenAll(SignIn(new FakeMailHttp()).AuthorizeAsync(PowerLoomHost.Vault, settings.Mailboxes[0].Id, GmailRedirect, CancellationToken.None), SignIn(new FakeMailHttp()).AuthorizeAsync(PowerLoomHost.Vault, "mbx-second", GmailRedirect, CancellationToken.None));

        Assert.All(both, started => Assert.True(started.Ok));
        Assert.Equal(["mbx-gmail", "mbx-second"], (await ReadAsync()).Pending.Select(entry => entry.MailboxId).Order());
    }

    [Fact]
    public async Task Concurrent_changes_of_the_settings_are_all_kept_and_a_token_rotation_never_brings_back_a_removed_mailbox()
    {
        await SaveAsync(new MailSettings());

        using var scope = host.Host.Services.CreateScope();
        var store = scope.ServiceProvider.GetRequiredService<MailSettingsStore>();

        await Task.WhenAll(Enumerable.Range(0, 8).Select(async number =>
        {
            using var each = host.Host.Services.CreateScope();

            await each.ServiceProvider.GetRequiredService<MailSettingsStore>().UpdateAsync(PowerLoomHost.Vault, all => { all.Mailboxes.Add(new MailboxConnection { Id = $"mbx-{number}", Name = $"box {number}", Kind = MailboxKinds.Gmail, RefreshToken = "old" }); return (0, true); }, CancellationToken.None);
        }));

        Assert.Equal(8, (await ReadAsync()).Mailboxes.Count);

        // The mailbox is removed while a rotation for it is on its way: the rotation finds nothing to change.
        await store.UpdateAsync(PowerLoomHost.Vault, all => { all.Mailboxes.RemoveAll(entry => entry.Id == "mbx-3"); return (0, true); }, CancellationToken.None);

        var http = new FakeMailHttp().Route(TokenUrlMicrosoft, (_, _) => (HttpStatusCode.OK, """{"access_token":"t","refresh_token":"rotated","expires_in":600}"""));
        var settings = await ReadAsync();

        settings.OAuth = new MailOAuthClients { MicrosoftClientId = "ms-id", MicrosoftClientSecret = "ms-secret", MicrosoftTenant = "contoso.test" };
        settings.Mailboxes.ForEach(entry => entry.Kind = MailboxKinds.Microsoft365);
        await SaveAsync(settings);
        await TokenSource(http).AccessTokenAsync(PowerLoomHost.Vault, "mbx-5", CancellationToken.None);
        await store.UpdateAsync(PowerLoomHost.Vault, all => { all.Mailboxes.RemoveAll(entry => entry.Id == "mbx-6"); return (0, true); }, CancellationToken.None);

        var after = (await ReadAsync()).Mailboxes;

        Assert.Equal("rotated", after.Single(entry => entry.Id == "mbx-5").RefreshToken);
        Assert.DoesNotContain(after, entry => entry.Id is "mbx-3" or "mbx-6");
        Assert.Equal(6, after.Count);
    }

    [Fact]
    public async Task An_id_token_that_cannot_be_read_is_a_readable_failure_and_the_sign_in_is_not_kept()
    {
        var settings = await SeedAsync(MailboxKinds.Gmail);
        var http = new FakeMailHttp().Route(TokenUrlGoogle, (_, _) => (HttpStatusCode.OK, """{"access_token":"a1","refresh_token":"refresh-new","expires_in":3600,"id_token":"not.a-token"}"""));
        var signIn = SignIn(http);
        var started = await signIn.AuthorizeAsync(PowerLoomHost.Vault, settings.Mailboxes[0].Id, GmailRedirect, CancellationToken.None);
        var state = HttpUtility.ParseQueryString(new Uri(started.Value!.Url).Query)["state"];

        var completed = await signIn.CompleteAsync(state, "code", null, CancellationToken.None);

        Assert.Contains("ID token could not be read", completed.Problem!.Detail);
        Assert.Equal("refresh-0", (await ReadAsync()).Mailboxes[0].RefreshToken);
    }

    [Fact]
    public async Task The_callback_refuses_an_unknown_expired_or_denied_sign_in()
    {
        var settings = await SeedAsync(MailboxKinds.Gmail);
        var http = new FakeMailHttp();
        var signIn = SignIn(http);
        var started = await signIn.AuthorizeAsync(PowerLoomHost.Vault, settings.Mailboxes[0].Id, GmailRedirect, CancellationToken.None);
        var state = HttpUtility.ParseQueryString(new Uri(started.Value!.Url).Query)["state"]!;

        Assert.Contains("not one PowerLoom started", (await signIn.CompleteAsync("garbage", "code", null, CancellationToken.None)).Problem!.Detail);
        Assert.Contains("expired", (await signIn.CompleteAsync($"{state[..state.IndexOf('.')]}.other", "code", null, CancellationToken.None)).Problem!.Detail);
        Assert.Contains("access_denied", (await signIn.CompleteAsync(state, null, "access_denied", CancellationToken.None)).Problem!.Detail);

        _time.Now = _time.Now.AddMinutes(16);

        Assert.Contains("expired", (await signIn.CompleteAsync(state, "code", null, CancellationToken.None)).Problem!.Detail);
        Assert.Empty(http.Requests);
    }

    [Fact]
    public async Task The_access_token_is_refreshed_with_the_refresh_token_cached_until_it_expires_and_refreshed_again()
    {
        await SeedAsync(MailboxKinds.Gmail);

        var http = new FakeMailHttp();
        var tokens = 0;

        http.Route(TokenUrlGoogle, (_, _) => (HttpStatusCode.OK, $$"""{"access_token":"access-{{++tokens}}","expires_in":3600}"""));

        var source = TokenSource(http);
        var id = (await ReadAsync()).Mailboxes[0].Id;

        Assert.Equal("access-1", await source.AccessTokenAsync(PowerLoomHost.Vault, id, CancellationToken.None));
        Assert.Equal("access-1", await source.AccessTokenAsync(PowerLoomHost.Vault, id, CancellationToken.None));

        var form = HttpUtility.ParseQueryString(Assert.Single(http.Requests).Body);

        Assert.Equal(("refresh_token", "refresh-0", "google-id", "google-secret"), (form["grant_type"], form["refresh_token"], form["client_id"], form["client_secret"]));

        _time.Now = _time.Now.AddMinutes(30);

        Assert.Equal("access-1", await source.AccessTokenAsync(PowerLoomHost.Vault, id, CancellationToken.None));

        _time.Now = _time.Now.AddMinutes(30);

        Assert.Equal("access-2", await source.AccessTokenAsync(PowerLoomHost.Vault, id, CancellationToken.None));
        Assert.Equal(2, http.Requests.Count);
    }

    [Fact]
    public async Task A_rotated_refresh_token_from_microsoft_is_saved_and_used_next()
    {
        await SeedAsync(MailboxKinds.Microsoft365);

        var http = new FakeMailHttp();
        var calls = 0;

        http.Route(TokenUrlMicrosoft, (_, _) => (HttpStatusCode.OK, $$"""{"access_token":"graph-{{++calls}}","refresh_token":"rotated-{{calls}}","expires_in":600}"""));

        var source = TokenSource(http);
        var id = (await ReadAsync()).Mailboxes[0].Id;

        await source.AccessTokenAsync(PowerLoomHost.Vault, id, CancellationToken.None);

        Assert.Equal("rotated-1", (await ReadAsync()).Mailboxes[0].RefreshToken);

        _time.Now = _time.Now.AddMinutes(11);
        await source.AccessTokenAsync(PowerLoomHost.Vault, id, CancellationToken.None);

        Assert.Equal("rotated-1", HttpUtility.ParseQueryString(http.Requests[1].Body)["refresh_token"]);
        Assert.Equal("rotated-2", (await ReadAsync()).Mailboxes[0].RefreshToken);
        Assert.Equal("openid email offline_access Mail.Read", HttpUtility.ParseQueryString(http.Requests[0].Body)["scope"]);
    }

    [Fact]
    public async Task A_refused_refresh_says_what_the_provider_answered()
    {
        await SeedAsync(MailboxKinds.Gmail);

        var http = new FakeMailHttp().Route(TokenUrlGoogle, (_, _) => (HttpStatusCode.BadRequest, """{"error":"invalid_grant","error_description":"Token has been expired or revoked."}"""));
        var id = (await ReadAsync()).Mailboxes[0].Id;
        var refused = await Assert.ThrowsAsync<MailRequestException>(() => TokenSource(http).AccessTokenAsync(PowerLoomHost.Vault, id, CancellationToken.None));

        Assert.Equal(400, refused.Status);
        Assert.Contains("invalid_grant", refused.Message);
    }

    [Theory]
    [InlineData("http://localhost:3130/settings/mail/callback")]
    [InlineData("http://127.0.0.1:3130/settings/mail/callback")]
    [InlineData("http://[::1]:3130/settings/mail/callback")]
    public async Task Gmail_signs_in_only_from_a_loopback_page_and_returns_to_it(string redirect)
    {
        var settings = await SeedAsync(MailboxKinds.Gmail);
        var started = await SignIn(new FakeMailHttp()).AuthorizeAsync(PowerLoomHost.Vault, settings.Mailboxes[0].Id, redirect, CancellationToken.None);

        Assert.True(started.Ok);
        Assert.Equal(redirect, started.Value!.RedirectUri);
    }

    [Theory]
    [InlineData("https://powerloom.example/settings/mail/callback")]
    [InlineData("http://powerloom.example:3130/settings/mail/callback")]
    [InlineData("https://127.0.0.1:3130/settings/mail/callback")]
    [InlineData("http://127.0.0.1:3130/settings/google-drive/callback")]
    [InlineData("http://127.0.0.1:3130/settings/mail/callback?next=x")]
    [InlineData("http://127.0.0.1:3130/settings/mail/callback#x")]
    [InlineData("http://127.0.0.1.evil.example/settings/mail/callback")]
    public async Task Gmail_refuses_a_return_address_that_is_not_the_loopback_callback_page(string redirect)
    {
        var settings = await SeedAsync(MailboxKinds.Gmail);
        var refused = await SignIn(new FakeMailHttp()).AuthorizeAsync(PowerLoomHost.Vault, settings.Mailboxes[0].Id, redirect, CancellationToken.None);

        Assert.False(refused.Ok);
        Assert.Contains("/settings/mail/callback", refused.Problem!.Detail);
        Assert.Empty((await ReadAsync()).Pending);
    }

    [Fact]
    public async Task A_gmail_sign_in_without_a_refresh_token_asks_to_sign_in_again_and_does_not_advise_revoking_googles_access()
    {
        var settings = await SeedAsync(MailboxKinds.Gmail);
        var http = new FakeMailHttp().Route(TokenUrlGoogle, (_, _) => (HttpStatusCode.OK, $$"""{"access_token":"a1","expires_in":3600,"id_token":"{{IdToken("pat@gmail.test")}}"}"""));
        var signIn = SignIn(http);
        var started = await signIn.AuthorizeAsync(PowerLoomHost.Vault, settings.Mailboxes[0].Id, GmailRedirect, CancellationToken.None);
        var state = HttpUtility.ParseQueryString(new Uri(started.Value!.Url).Query)["state"];

        var completed = await signIn.CompleteAsync(state, "code", null, CancellationToken.None);

        Assert.Contains("sign the mailbox in again", completed.Problem!.Detail);
        Assert.DoesNotContain("remove PowerLoom's access", completed.Problem.Detail);
    }

    [Fact]
    public async Task A_gmail_mailbox_whose_vault_has_no_google_client_cannot_refresh_and_says_to_set_the_google_account_up()
    {
        await SeedAsync(MailboxKinds.Gmail);
        await SaveGoogleClientAsync("", "");

        var http = new FakeMailHttp();
        var id = (await ReadAsync()).Mailboxes[0].Id;
        var refused = await Assert.ThrowsAsync<MailRequestException>(() => TokenSource(http).AccessTokenAsync(PowerLoomHost.Vault, id, CancellationToken.None));

        Assert.Contains("Set up the Google account first", refused.Message);
        Assert.Empty(http.Requests);
    }

    [Fact]
    public async Task A_gmail_sign_in_whose_google_client_is_gone_before_the_callback_is_refused_without_trading_the_code()
    {
        var settings = await SeedAsync(MailboxKinds.Gmail);
        var http = new FakeMailHttp();
        var signIn = SignIn(http);
        var started = await signIn.AuthorizeAsync(PowerLoomHost.Vault, settings.Mailboxes[0].Id, GmailRedirect, CancellationToken.None);
        var state = HttpUtility.ParseQueryString(new Uri(started.Value!.Url).Query)["state"];

        await SaveGoogleClientAsync("", "");

        var completed = await signIn.CompleteAsync(state, "code", null, CancellationToken.None);

        Assert.Contains("Set up the Google account first", completed.Problem!.Detail);
        Assert.Empty(http.Requests);
    }

    [Fact]
    public async Task The_authorise_endpoint_takes_the_redirect_of_the_configuration_page_and_the_complete_endpoint_refuses_an_unknown_sign_in()
    {
        var settings = await SeedAsync(MailboxKinds.Gmail);
        var started = await host.Host.PostJson(new AuthorizeMailboxRequest(GmailRedirect), $"/api/vaults/{PowerLoomHost.Vault}/mail/mailboxes/{settings.Mailboxes[0].Id}/authorize").Receive<MailAuthorizeUrl>();
        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CompleteMailSignInRequest("garbage", "code", null)).ToUrl("/api/mail/oauth/complete");
            scenario.IgnoreStatusCode();
        });

        Assert.Equal(("google-id", GmailRedirect), (HttpUtility.ParseQueryString(new Uri(started!.Url).Query)["client_id"], started.RedirectUri));
        Assert.Equal(400, refused.Context.Response.StatusCode);
        Assert.Contains("not one PowerLoom started", await refused.ReadAsTextAsync());
    }

    private MailSignIn SignIn(FakeMailHttp http, string baseUrl = "https://powerloom.test")
    {
        var scope = host.Host.Services.CreateScope();

        return new MailSignIn(scope.ServiceProvider.GetRequiredService<MailSettingsStore>(), new OAuthTokens(http), scope.ServiceProvider.GetRequiredService<MailOAuthApps>(), new MailTokenCache(), Options.Create(new MailOptions { PublicBaseUrl = baseUrl }), _time);
    }

    private MailTokenSource TokenSource(FakeMailHttp http)
    {
        var scope = host.Host.Services.CreateScope();

        return new MailTokenSource(new OAuthTokens(http), scope.ServiceProvider.GetRequiredService<MailOAuthApps>(), scope.ServiceProvider.GetRequiredService<MailSettingsStore>(), new MailTokenCache(), _time);
    }

    private async Task<MailSettings> SeedAsync(string kind)
    {
        var settings = new MailSettings
        {
            OAuth = new MailOAuthClients { MicrosoftClientId = "ms-id", MicrosoftClientSecret = "ms-secret", MicrosoftTenant = "contoso.test" },
            Mailboxes = [new MailboxConnection { Id = $"mbx-{kind}", Name = $"{kind} box".Replace("microsoft365", "m365"), Kind = kind, RefreshToken = kind == MailboxKinds.Imap ? "" : "refresh-0", ImapHost = "imap.test", ImapUser = "me", ImapPassword = "pw" }],
        };

        await SaveAsync(settings);
        await SaveGoogleClientAsync("google-id", "google-secret");

        return settings;
    }

    private async Task ResetAsync()
    {
        await SaveAsync(new MailSettings());
        await SaveGoogleClientAsync("", "");
    }

    // The vault's Google account client, which Gmail mailboxes sign in with (user decision 2026-11-29).
    private async Task SaveGoogleClientAsync(string id, string secret)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<GoogleDriveSettingsStore>().SaveAsync(PowerLoomHost.Vault, new GoogleDriveSettings { ClientId = id, ClientSecret = secret }, CancellationToken.None);
    }

    private async Task SaveAsync(MailSettings settings)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<MailSettingsStore>().SaveAsync(PowerLoomHost.Vault, settings, CancellationToken.None);
    }

    private async Task<MailSettings> ReadAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<MailSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None);
    }

    private static string IdToken(string email) => $"x.{Base64Url.Encode(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new { email })))}.y";
}
