using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using PowerLoom.Features.GoogleCalendar;
using PowerLoom.Features.GoogleCalendar.Models;
using PowerLoom.Features.GoogleAccount.Models;
using PowerLoom.GoogleDriveIntegration.Client.Models;
using PowerLoom.Infrastructure.Google;

namespace PowerLoom.GoogleDriveIntegration.Client;

// Google Calendar's REST API (v3). The sign-in's scopes reach only calendars PowerLoom made, and free/busy times.
public sealed class GoogleCalendarApi(GoogleHttp google, GoogleTokens tokens) : ICalendarApi
{
    private const string ApiUrl = "https://www.googleapis.com/calendar/v3";
    private const string CalendarName = "PowerLoom";
    private const string PrimaryCalendar = "primary";
    private const string SlotProperty = "powerloomSlot";
    private const string FreeTransparency = "transparent";
    private const string BusyTransparency = "opaque";
    private const string QueryTimeFormat = "yyyy-MM-dd'T'HH:mm:sszzz";

    // Google's largest page.
    private const int PageSize = 2500;

    private static readonly JsonSerializerOptions CalendarJson = new(JsonSerializerDefaults.Web);

    public async Task<string> EnsureCalendarAsync(CalendarAccount account, string calendarId, CancellationToken cancellation)
    {
        if (calendarId.Length > 0 && await ExistsAsync(account, calendarId, cancellation))
            return calendarId;

        using var response = await SendAsync(account, HttpMethod.Post, $"{ApiUrl}/calendars", new NewCalendarDto(CalendarName), cancellation);
        var created = await GoogleHttp.ReadAsync<CalendarIdDto>(response, CalendarJson, cancellation);

        return created.Id;
    }

    public async Task<IReadOnlyList<CalendarEvent>> ListEventsAsync(CalendarAccount account, string calendarId, DateTimeOffset? from, CancellationToken cancellation)
    {
        var events = new List<CalendarEvent>();
        string? pageToken = null;

        do
        {
            var page = await EventsPageAsync(account, EventsPageUrl(calendarId, from, pageToken), cancellation);

            events.AddRange((page.Items ?? []).Select(EventOf));
            pageToken = page.NextPageToken;
        }
        while (pageToken is not null);

        return events;
    }

    public async Task<CalendarEvent> InsertEventAsync(CalendarAccount account, string calendarId, CalendarEventDraft draft, CancellationToken cancellation)
    {
        using var response = await SendAsync(account, HttpMethod.Post, EventsUrl(calendarId), BodyOf(draft), cancellation);

        return EventOf(await GoogleHttp.ReadAsync<EventDto>(response, CalendarJson, cancellation));
    }

    public async Task PatchEventAsync(CalendarAccount account, string calendarId, string eventId, CalendarEventDraft draft, CancellationToken cancellation)
    {
        using var response = await SendAsync(account, HttpMethod.Patch, EventUrl(calendarId, eventId), BodyOf(draft), cancellation);

        await GoogleHttp.EnsureSuccessAsync(response, cancellation);
    }

    public async Task DeleteEventAsync(CalendarAccount account, string calendarId, string eventId, CancellationToken cancellation)
    {
        using var response = await SendAsync(account, HttpMethod.Delete, EventUrl(calendarId, eventId), null, cancellation);

        if (IsGone(response))
            return;

        await GoogleHttp.EnsureSuccessAsync(response, cancellation);
    }

    public async Task<IReadOnlyList<BusyTime>> BusyAsync(CalendarAccount account, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellation)
    {
        var query = new FreeBusyRequestDto(from, to, [new CalendarIdDto(PrimaryCalendar)]);
        using var response = await SendAsync(account, HttpMethod.Post, $"{ApiUrl}/freeBusy", query, cancellation);
        var answer = await GoogleHttp.ReadAsync<FreeBusyAnswerDto>(response, CalendarJson, cancellation);

        return BusyOfPrimary(answer);
    }

    private async Task<bool> ExistsAsync(CalendarAccount account, string calendarId, CancellationToken cancellation)
    {
        using var response = await SendAsync(account, HttpMethod.Get, CalendarUrl(calendarId), null, cancellation);

        if (IsGone(response))
            return false;

        await GoogleHttp.EnsureSuccessAsync(response, cancellation);

        return true;
    }

    private async Task<EventsPageDto> EventsPageAsync(CalendarAccount account, string url, CancellationToken cancellation)
    {
        using var response = await SendAsync(account, HttpMethod.Get, url, null, cancellation);

        return await GoogleHttp.ReadAsync<EventsPageDto>(response, CalendarJson, cancellation);
    }

    private async Task<HttpResponseMessage> SendAsync(CalendarAccount account, HttpMethod method, string url, object? body, CancellationToken cancellation)
    {
        var client = new GoogleClient(account.ClientId, account.ClientSecret);
        var accessToken = await tokens.AccessTokenAsync(client, account.RefreshToken, cancellation);
        using var request = new HttpRequestMessage(method, url);

        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        request.Content = body is null ? null : JsonContent.Create(body, body.GetType(), options: CalendarJson);

        return await google.SendAsync(request, cancellation);
    }

    // A calendar or event that is not there answers 404, a deleted event 410.
    private static bool IsGone(HttpResponseMessage response) => response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone;

    // Google reports a calendar it can't read inside a successful answer; taking that as no busy time would read as free.
    private static IReadOnlyList<BusyTime> BusyOfPrimary(FreeBusyAnswerDto answer)
    {
        var primary = answer.Calendars?.GetValueOrDefault(PrimaryCalendar) ?? throw new GoogleRequestException(502, "Google gave no busy times for the primary calendar.");

        if (primary.Errors is { Count: > 0 })
            throw new GoogleRequestException(502, $"Google couldn't read the primary calendar's busy times: {string.Join(", ", primary.Errors.Select(error => error.Reason))}");

        return primary.Busy ?? [];
    }

    private static string CalendarUrl(string calendarId) => $"{ApiUrl}/calendars/{Uri.EscapeDataString(calendarId)}";

    private static string EventsUrl(string calendarId) => $"{CalendarUrl(calendarId)}/events";

    private static string EventUrl(string calendarId, string eventId) => $"{EventsUrl(calendarId)}/{Uri.EscapeDataString(eventId)}";

    private static string EventsPageUrl(string calendarId, DateTimeOffset? from, string? pageToken)
    {
        var url = $"{EventsUrl(calendarId)}?singleEvents=true&maxResults={PageSize}";

        if (from is not null)
            url += $"&timeMin={Uri.EscapeDataString(from.Value.ToString(QueryTimeFormat, CultureInfo.InvariantCulture))}";

        if (pageToken is not null)
            url += $"&pageToken={Uri.EscapeDataString(pageToken)}";

        return url;
    }

    // The null `date` is written on purpose: a patch must clear it on an event someone made all-day.
    private static EventDto BodyOf(CalendarEventDraft draft)
    {
        var properties = new ExtendedPropertiesDto(new Dictionary<string, string> { [SlotProperty] = draft.Slot });
        var transparency = draft.Busy ? BusyTransparency : FreeTransparency;

        return new EventDto(null, draft.Title, new EventTimeDto(draft.Start, null), new EventTimeDto(draft.End, null), transparency, properties);
    }

    // Google leaves `transparency` out of a busy event.
    private static CalendarEvent EventOf(EventDto item)
    {
        var slot = item.ExtendedProperties?.Private?.GetValueOrDefault(SlotProperty);

        return new CalendarEvent(item.Id!, slot, item.Summary ?? "", item.Start?.DateTime, item.End?.DateTime, item.Transparency != FreeTransparency);
    }
}
