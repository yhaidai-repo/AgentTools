using System.Net;
using System.Text.Json;
using PowerLoom.Api.Tests.GoogleDrive;
using PowerLoom.Features.GoogleCalendar.Models;
using PowerLoom.GoogleDriveIntegration.Client;
using PowerLoom.Infrastructure.Google;

namespace PowerLoom.Api.Tests.GoogleCalendar;

// The Calendar client against answers in the shape Google's reference documents; Google itself is never called.
public sealed class GoogleCalendarApiTests
{
    private static readonly CalendarAccount Account = new("client-1", "secret-1", "refresh-1");

    private static readonly DateTimeOffset Nine = new(2026, 11, 30, 9, 0, 0, TimeSpan.Zero);

    private const string Tokens = """{"access_token":"ya29.a0Af","expires_in":3599,"token_type":"Bearer"}""";

    private const string TimedEvent = """
        {"kind":"calendar#event","id":"e1","status":"confirmed","summary":"Result: Login","transparency":"transparent",
         "start":{"dateTime":"2026-11-30T11:00:00+02:00","timeZone":"Europe/Kyiv"},"end":{"dateTime":"2026-11-30T11:30:00+02:00","timeZone":"Europe/Kyiv"},
         "extendedProperties":{"private":{"powerloomSlot":"slot-1"}}}
        """;

    [Fact]
    public async Task A_calendar_that_exists_is_kept_and_nothing_is_created()
    {
        var google = Google(_ => ScriptedGoogle.Json("""{"kind":"calendar#calendar","id":"cal-1@group.calendar.google.com","summary":"PowerLoom"}"""));

        var id = await Api(google).EnsureCalendarAsync(Account, "cal-1@group.calendar.google.com", CancellationToken.None);

        Assert.Equal("cal-1@group.calendar.google.com", id);
        Assert.Equal(["GET /calendar/v3/calendars/cal-1%40group.calendar.google.com"], Calls(google));
        Assert.Equal("Bearer ya29.a0Af", google.Requests[^1].Headers.Authorization!.ToString());
    }

    [Theory]
    [InlineData(HttpStatusCode.NotFound)]
    [InlineData(HttpStatusCode.Gone)]
    public async Task A_deleted_calendar_is_created_again(HttpStatusCode gone)
    {
        var google = Google(request => request.Method == HttpMethod.Get ? new HttpResponseMessage(gone) : ScriptedGoogle.Json("""{"id":"cal-2"}"""));

        var id = await Api(google).EnsureCalendarAsync(Account, "cal-1", CancellationToken.None);

        Assert.Equal("cal-2", id);
        Assert.Equal(["GET /calendar/v3/calendars/cal-1", "POST /calendar/v3/calendars"], Calls(google));
        Assert.Equal("""{"summary":"PowerLoom"}""", google.Bodies[^1]);
    }

    [Fact]
    public async Task A_refused_look_at_the_calendar_creates_no_second_one()
    {
        var google = Google(_ => new HttpResponseMessage(HttpStatusCode.Forbidden));

        var error = await Assert.ThrowsAsync<GoogleRequestException>(() => Api(google).EnsureCalendarAsync(Account, "cal-1", CancellationToken.None));

        Assert.Equal(403, error.Status);
        Assert.Single(Calls(google));
    }

    [Fact]
    public async Task Events_are_read_page_by_page_with_their_slot_and_busy_state()
    {
        var google = Google(request => ScriptedGoogle.Json(request.RequestUri!.Query.Contains("pageToken=next")
            ? """{"items":[{"id":"e2","summary":"Holiday","start":{"date":"2026-12-01"},"end":{"date":"2026-12-02"}}]}"""
            : $$"""{"items":[{{TimedEvent}}],"nextPageToken":"next"}"""));

        var events = await Api(google).ListEventsAsync(Account, "cal-1", Nine, CancellationToken.None);

        var eleven = new DateTimeOffset(2026, 11, 30, 11, 0, 0, TimeSpan.FromHours(2));

        Assert.Equal(
            [new CalendarEvent("e1", "slot-1", "Result: Login", eleven, eleven.AddMinutes(30), false), new CalendarEvent("e2", null, "Holiday", null, null, true)],
            events);
        Assert.Equal("?singleEvents=true&maxResults=2500&timeMin=2026-11-30T09%3A00%3A00%2B00%3A00", google.Requests[1].RequestUri!.Query);
        // One access token serves both pages.
        Assert.Equal(3, google.Requests.Count);
    }

    [Fact]
    public async Task An_event_is_added_with_its_slot_as_a_private_property()
    {
        var google = Google(_ => ScriptedGoogle.Json(TimedEvent));

        var added = await Api(google).InsertEventAsync(Account, "cal-1", new CalendarEventDraft("slot-1", "Result: Login", Nine, Nine.AddHours(1), false), CancellationToken.None);

        using var body = JsonDocument.Parse(google.Bodies[^1]);

        Assert.Equal("e1", added.Id);
        Assert.Equal(["POST /calendar/v3/calendars/cal-1/events"], Calls(google));
        Assert.False(body.RootElement.TryGetProperty("id", out _));
        Assert.Equal("Result: Login", body.RootElement.GetProperty("summary").GetString());
        Assert.Equal("transparent", body.RootElement.GetProperty("transparency").GetString());
        Assert.Equal(Nine, body.RootElement.GetProperty("start").GetProperty("dateTime").GetDateTimeOffset());
        Assert.Equal("slot-1", body.RootElement.GetProperty("extendedProperties").GetProperty("private").GetProperty("powerloomSlot").GetString());
    }

    [Fact]
    public async Task A_patch_clears_an_all_day_date_and_sets_a_busy_event()
    {
        var google = Google(_ => ScriptedGoogle.Json(TimedEvent));

        await Api(google).PatchEventAsync(Account, "cal-1", "e1", new CalendarEventDraft("slot-1", "Login: review (you)", Nine, Nine.AddHours(1), true), CancellationToken.None);

        using var body = JsonDocument.Parse(google.Bodies[^1]);

        Assert.Equal(["PATCH /calendar/v3/calendars/cal-1/events/e1"], Calls(google));
        Assert.Equal(JsonValueKind.Null, body.RootElement.GetProperty("start").GetProperty("date").ValueKind);
        Assert.Equal("opaque", body.RootElement.GetProperty("transparency").GetString());
    }

    [Theory]
    [InlineData(HttpStatusCode.NoContent)]
    [InlineData(HttpStatusCode.Gone)]
    [InlineData(HttpStatusCode.NotFound)]
    public async Task Removing_an_event_succeeds_also_when_it_is_already_gone(HttpStatusCode answer)
    {
        var google = Google(_ => new HttpResponseMessage(answer));

        await Api(google).DeleteEventAsync(Account, "cal-1", "e1", CancellationToken.None);

        Assert.Equal(["DELETE /calendar/v3/calendars/cal-1/events/e1"], Calls(google));
    }

    [Fact]
    public async Task The_primary_calendars_busy_times_are_read()
    {
        var google = Google(_ => ScriptedGoogle.Json("""
            {"kind":"calendar#freeBusy","timeMin":"2026-11-30T09:00:00.000Z","timeMax":"2026-12-01T09:00:00.000Z",
             "calendars":{"primary":{"busy":[{"start":"2026-11-30T10:00:00Z","end":"2026-11-30T10:30:00Z"}]}}}
            """));

        var busy = await Api(google).BusyAsync(Account, Nine, Nine.AddDays(1), CancellationToken.None);

        Assert.Equal([new BusyTime(Nine.AddHours(1), Nine.AddMinutes(90))], busy);
        Assert.Equal(["POST /calendar/v3/freeBusy"], Calls(google));
        Assert.Equal("""{"timeMin":"2026-11-30T09:00:00+00:00","timeMax":"2026-12-01T09:00:00+00:00","items":[{"id":"primary"}]}""", google.Bodies[^1].Replace("\\u002B", "+"));
    }

    [Theory]
    [InlineData("""{"calendars":{"primary":{"errors":[{"domain":"global","reason":"notFound"}],"busy":[]}}}""")]
    [InlineData("""{"calendars":{}}""")]
    public async Task A_calendar_google_cant_read_is_a_failure_not_free_time(string answer)
    {
        var google = Google(_ => ScriptedGoogle.Json(answer));

        await Assert.ThrowsAsync<GoogleRequestException>(() => Api(google).BusyAsync(Account, Nine, Nine.AddDays(1), CancellationToken.None));
    }

    [Fact]
    public async Task A_revoked_sign_in_and_an_unreachable_google_are_googles_failure()
    {
        var revoked = new ScriptedGoogle(_ => new HttpResponseMessage(HttpStatusCode.BadRequest) { Content = new StringContent("""{"error":"invalid_grant"}""") });
        var unreachable = new ScriptedGoogle(_ => throw new HttpRequestException("no route"));

        var refused = await Assert.ThrowsAsync<GoogleRequestException>(() => Api(revoked).BusyAsync(Account, Nine, Nine.AddDays(1), CancellationToken.None));
        var down = await Assert.ThrowsAsync<GoogleRequestException>(() => Api(unreachable).BusyAsync(Account, Nine, Nine.AddDays(1), CancellationToken.None));

        Assert.Contains("sign-in expired", refused.Message);
        Assert.Equal(502, down.Status);
    }

    // Google with its token endpoint answering and `answer` for the Calendar API.
    private static ScriptedGoogle Google(Func<HttpRequestMessage, HttpResponseMessage> answer)
    {
        return new ScriptedGoogle(request => request.RequestUri!.Host == "oauth2.googleapis.com" ? ScriptedGoogle.Json(Tokens) : answer(request));
    }

    private static IEnumerable<string> Calls(ScriptedGoogle google)
    {
        return google.Requests.Where(request => request.RequestUri!.Host == "www.googleapis.com").Select(request => $"{request.Method} {request.RequestUri!.AbsolutePath}");
    }

    private static GoogleCalendarApi Api(ScriptedGoogle google)
    {
        var http = new GoogleHttp(google);

        return new GoogleCalendarApi(http, new GoogleTokens(http, TimeProvider.System));
    }
}
