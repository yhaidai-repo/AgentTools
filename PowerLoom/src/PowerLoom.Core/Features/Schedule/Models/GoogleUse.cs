namespace PowerLoom.Features.Schedule.Models;

// Whether a forecast counted Google's busy times and moved events: Calendar is off or not allowed, or Google failed.
public static class GoogleUse
{
    public const string Used = "used";

    public const string Off = "off";

    public const string Failed = "failed";
}
