using PowerLoom.GoogleDriveIntegration.Client;

namespace PowerLoom.Api.Tests.GoogleCalendar;

// Google's raw error body never reaches the user: each cause becomes one plain sentence.
public sealed class GoogleErrorReaderTests
{
    private const string ActivationUrl = "https://console.developers.google.com/apis/api/calendar-json.googleapis.com/overview?project=1055907831125";

    private static readonly Uri CalendarRequest = new("https://www.googleapis.com/calendar/v3/calendars");
    private static readonly Uri DriveRequest = new("https://www.googleapis.com/drive/v3/files/abc");

    [Fact]
    public void An_api_that_is_off_says_so_and_gives_the_activation_page()
    {
        var answer = GoogleErrorReader.Read(403, ServiceDisabled(ActivationUrl), CalendarRequest);

        Assert.Equal("Google Calendar API is off in your Google Cloud project. Enable it, then try again.", answer.Message);
        Assert.Equal(ActivationUrl, answer.ActivationUrl);
    }

    [Fact]
    public void The_drive_api_is_named_by_its_own_name()
    {
        var answer = GoogleErrorReader.Read(403, ServiceDisabled(ActivationUrl), DriveRequest);

        Assert.Equal("Google Drive API is off in your Google Cloud project. Enable it, then try again.", answer.Message);
    }

    [Fact]
    public void The_older_access_not_configured_reason_means_the_api_is_off_too()
    {
        var body = """{"error":{"code":403,"message":"x","errors":[{"reason":"accessNotConfigured"}]}}""";

        var answer = GoogleErrorReader.Read(403, body, CalendarRequest);

        Assert.StartsWith("Google Calendar API is off", answer.Message);
        Assert.Null(answer.ActivationUrl);
    }

    [Theory]
    [InlineData("http://console.developers.google.com/apis/x")]
    [InlineData("https://evil.example.com/apis/x")]
    [InlineData("https://console.developers.google.com.evil.example.com/x")]
    [InlineData("javascript:alert(1)")]
    [InlineData("not a url")]
    public void An_activation_page_outside_googles_consoles_gets_no_link(string url)
    {
        var answer = GoogleErrorReader.Read(403, ServiceDisabled(url), CalendarRequest);

        Assert.StartsWith("Google Calendar API is off", answer.Message);
        Assert.Null(answer.ActivationUrl);
    }

    [Fact]
    public void The_cloud_console_is_a_safe_activation_page_too()
    {
        var answer = GoogleErrorReader.Read(403, ServiceDisabled("https://console.cloud.google.com/apis/library/calendar-json.googleapis.com"), CalendarRequest);

        Assert.Equal("https://console.cloud.google.com/apis/library/calendar-json.googleapis.com", answer.ActivationUrl);
    }

    [Theory]
    [InlineData("""{"error":{"code":403,"message":"Insufficient Permission","errors":[{"reason":"insufficientPermissions"}]}}""")]
    [InlineData("""{"error":{"code":403,"message":"x","details":[{"reason":"ACCESS_TOKEN_SCOPE_INSUFFICIENT"}]}}""")]
    public void A_missing_permission_asks_for_a_new_sign_in(string body)
    {
        var answer = GoogleErrorReader.Read(403, body, CalendarRequest);

        Assert.Equal("Google didn't allow this. Sign in with Google again and allow Calendar.", answer.Message);
    }

    [Theory]
    [InlineData(401, """{"error":{"code":401,"message":"Invalid Credentials","status":"UNAUTHENTICATED"}}""")]
    [InlineData(400, """{"error":"invalid_grant","error_description":"Token has been expired or revoked."}""")]
    public void An_expired_sign_in_asks_to_sign_in_again(int status, string body)
    {
        Assert.Equal("The Google sign-in expired. Sign in again.", GoogleErrorReader.Read(status, body, CalendarRequest).Message);
    }

    [Theory]
    [InlineData(429, "")]
    [InlineData(403, """{"error":{"code":403,"message":"Rate Limit Exceeded","errors":[{"reason":"rateLimitExceeded"}]}}""")]
    public void A_rate_limit_says_google_is_busy(int status, string body)
    {
        Assert.Equal("Google is busy. Try again in a minute.", GoogleErrorReader.Read(status, body, CalendarRequest).Message);
    }

    [Fact]
    public void Another_refusal_says_googles_message_in_one_short_sentence()
    {
        var answer = GoogleErrorReader.Read(404, """{"error":{"code":404,"message":"Not Found"}}""", CalendarRequest);

        Assert.Equal("Google answered 404: Not Found", answer.Message);
    }

    [Fact]
    public void A_long_message_is_cut_at_a_word()
    {
        var message = string.Join(' ', Enumerable.Repeat("wordy", 60));

        var answer = GoogleErrorReader.Read(400, $$$"""{"error":{"code":400,"message":"{{{message}}}"}}""", CalendarRequest);

        Assert.EndsWith("wordy…", answer.Message);
        Assert.True(answer.Message.Length < 190);
    }

    [Theory]
    [InlineData("<html>Bad gateway</html>")]
    [InlineData("")]
    [InlineData("[1,2]")]
    public void A_body_that_isnt_googles_json_error_is_never_shown(string body)
    {
        var answer = GoogleErrorReader.Read(502, body, CalendarRequest);

        Assert.Equal("Google answered 502 and gave no reason.", answer.Message);
        Assert.DoesNotContain("html", answer.Message);
    }

    private static string ServiceDisabled(string activationUrl)
    {
        return $$$"""
            {"error":{"code":403,"message":"Google Calendar API has not been used in project 1055907831125 before or it is disabled.","status":"PERMISSION_DENIED",
            "details":[{"@type":"type.googleapis.com/google.rpc.ErrorInfo","reason":"SERVICE_DISABLED","domain":"googleapis.com","metadata":{"activationUrl":"{{{activationUrl}}}","service":"calendar-json.googleapis.com"}}]}}
            """;
    }
}
