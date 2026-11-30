using System.Net;
using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Features.GoogleCalendar;
using PowerLoom.Features.GoogleCalendar.Models;
using PowerLoom.GoogleDriveIntegration.Features.Calendar.Models;
using PowerLoom.GoogleDriveIntegration.Features.Connection.Models;
using PowerLoom.GoogleDriveIntegration.Settings;

namespace PowerLoom.Api.Tests.GoogleCalendar;

// Configuration → Data → Google account → Google Calendar (user decision 2026-11-28): Google is called only while the
// switch is on and the sign-in allows Calendar.
[Collection(PowerLoomCollection.Name)]
public sealed class GoogleCalendarConnectionTests(PowerLoomHost host)
{
    private static readonly string AccountUrl = $"/api/vaults/{PowerLoomHost.Vault}/google-drive";
    private static readonly string Url = $"/api/vaults/{PowerLoomHost.Vault}/google-calendar";

    private FakeGoogleApi Google => host.Host.Services.GetRequiredService<FakeGoogleApi>();

    private FakeCalendarApi Calendar => host.Host.Services.GetRequiredService<FakeCalendarApi>();

    [Fact]
    public async Task Signing_in_keeps_what_was_allowed_and_signing_out_forgets_it()
    {
        await SignInAsync(GoogleScopes.Calendar);

        var allowed = await StoredAccountAsync();

        await host.Host.Scenario(scenario => scenario.Delete.Url($"{AccountUrl}/sign-in"));

        Assert.Equal(GoogleScopes.Calendar, allowed.GrantedScopes);
        Assert.Empty((await StoredAccountAsync()).GrantedScopes);
    }

    [Fact]
    public async Task Calendar_switched_off_calls_google_for_nothing()
    {
        await SignInAsync(GoogleScopes.Calendar);
        var saved = await SwitchAsync(false);
        var before = Calendar.Calls.Count;

        await CreateRefusedAsync();

        Assert.Equal((false, true), (saved.Enabled, saved.SignedIn));
        Assert.Null(await OpenAsync());
        Assert.Equal(before, Calendar.Calls.Count);
    }

    [Fact]
    public async Task A_sign_in_that_doesnt_allow_calendar_calls_google_for_nothing()
    {
        await SignInAsync([GoogleScopes.FreeBusy]);
        var saved = await SwitchAsync(true);
        var before = Calendar.Calls.Count;

        await CreateRefusedAsync();

        Assert.Equal((true, false), (saved.Enabled, saved.SignedIn));
        Assert.Null(await OpenAsync());
        Assert.Equal(before, Calendar.Calls.Count);
    }

    [Fact]
    public async Task The_calendar_is_created_once_kept_and_made_again_after_it_was_deleted()
    {
        await SignInAsync(GoogleScopes.Calendar);
        await SwitchAsync(true);

        var created = await CreateAsync();
        var first = (await StoredCalendarAsync()).CalendarId;

        await CreateAsync();

        var kept = (await StoredCalendarAsync()).CalendarId;

        Calendar.Calendars.Remove(first);
        await CreateAsync();

        var again = (await StoredCalendarAsync()).CalendarId;

        Assert.True(created.HasCalendar);
        Assert.NotEqual("", first);
        Assert.Equal(first, kept);
        Assert.NotEqual(first, again);
        Assert.True((await StoredCalendarAsync()).Enabled);
    }

    [Fact]
    public async Task Googles_refusal_is_said_and_no_calendar_is_kept_for_it()
    {
        await SignInAsync(GoogleScopes.Calendar);
        await SwitchAsync(true);
        var before = (await StoredCalendarAsync()).CalendarId;

        Calendar.Refusal = "Google answered 403: Calendar API has not been used in this project";

        try
        {
            await CreateRefusedAsync();
        }
        finally
        {
            Calendar.Refusal = null;
        }

        Assert.Equal(before, (await StoredCalendarAsync()).CalendarId);
    }

    [Fact]
    public async Task An_api_that_is_off_comes_back_as_a_plain_sentence_with_the_activation_link()
    {
        await SignInAsync(GoogleScopes.Calendar);
        await SwitchAsync(true);

        Calendar.Refusal = "Google Calendar API is off in your Google Cloud project. Enable it, then try again.";
        Calendar.RefusalActivationUrl = "https://console.developers.google.com/apis/api/calendar-json.googleapis.com/overview?project=1";

        string body;

        try
        {
            var response = await host.Host.Scenario(scenario =>
            {
                scenario.Post.Url($"{Url}/calendar");
                scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
            });

            body = await response.ReadAsTextAsync();
        }
        finally
        {
            Calendar.Refusal = null;
            Calendar.RefusalActivationUrl = null;
        }

        using var problem = System.Text.Json.JsonDocument.Parse(body);
        var link = problem.RootElement.GetProperty("link");

        Assert.Equal("Google Calendar API is off in your Google Cloud project. Enable it, then try again.", problem.RootElement.GetProperty("detail").GetString());
        Assert.Equal("Enable it", link.GetProperty("label").GetString());
        Assert.StartsWith("https://console.developers.google.com/", link.GetProperty("url").GetString());
    }

    private async Task SignInAsync(IReadOnlyList<string> grantedScopes)
    {
        Google.GrantedScopes = grantedScopes;
        await host.Host.PutJson(new SaveGoogleDriveRequest(false, "client-calendar", "secret-calendar"), AccountUrl).Receive<GoogleDriveSummary>();
        await host.Host.PostJson(new GoogleSignInRequest(FakeGoogleApi.GoodCode, "v", "http://127.0.0.1:3100/x"), $"{AccountUrl}/sign-in").Receive<GoogleDriveSummary>();
    }

    private async Task<GoogleCalendarSummary> SwitchAsync(bool enabled)
    {
        return (await host.Host.PutJson(new SaveGoogleCalendarRequest(enabled), Url).Receive<GoogleCalendarSummary>())!;
    }

    private async Task<GoogleCalendarSummary> CreateAsync()
    {
        var response = await host.Host.Scenario(scenario => scenario.Post.Url($"{Url}/calendar"));

        return (await response.ReadAsJsonAsync<GoogleCalendarSummary>())!;
    }

    private async Task CreateRefusedAsync()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Url($"{Url}/calendar");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });
    }

    private async Task<CalendarAccount?> OpenAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<VaultCalendar>().OpenAsync(PowerLoomHost.Vault, CancellationToken.None);
    }

    private async Task<GoogleCalendarSettings> StoredCalendarAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<GoogleCalendarSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None);
    }

    private async Task<GoogleDriveSettings> StoredAccountAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<GoogleDriveSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None);
    }
}
