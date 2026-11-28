namespace PowerLoom.GoogleDriveIntegration.Settings;

// The scopes Calendar needs; the web's sign-in asks for them together with Drive's.
public static class GoogleScopes
{
    public const string CalendarsMadeHere = "https://www.googleapis.com/auth/calendar.app.created";
    public const string FreeBusy = "https://www.googleapis.com/auth/calendar.events.freebusy";

    public static readonly IReadOnlyList<string> Calendar = [CalendarsMadeHere, FreeBusy];
}
