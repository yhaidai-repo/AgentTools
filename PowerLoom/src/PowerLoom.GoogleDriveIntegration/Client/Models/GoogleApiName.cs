namespace PowerLoom.GoogleDriveIntegration.Client.Models;

// How the user knows the Google API a request went to: "Google Calendar API" in a sentence, "Calendar" as the access to allow.
public sealed record GoogleApiName(string Full, string Short)
{
    private static readonly GoogleApiName Calendar = new("Google Calendar API", "Calendar");
    private static readonly GoogleApiName Drive = new("Google Drive API", "Drive");
    private static readonly GoogleApiName Other = new("The Google API", "access");

    public static GoogleApiName Of(Uri? requested)
    {
        var path = requested?.AbsolutePath ?? "";

        if (path.StartsWith("/calendar/", StringComparison.OrdinalIgnoreCase))
            return Calendar;

        return path.StartsWith("/drive/", StringComparison.OrdinalIgnoreCase) ? Drive : Other;
    }
}
