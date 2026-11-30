namespace PowerLoom.Features.Vaults.WorkHours.Models;

// The vault's working time (config key `vault:<name>:workHours`): the user's own stages of a task are planned inside it.
// Days are ISO weekdays (1 = Monday), Start and End are "HH:mm" in TimeZone (an IANA id). The TypeScript side has the same
// default (DEFAULT_WORK_HOURS). A vault that chose none works these hours in this PC's zone, not UTC (WorkHoursDefaults).
public sealed class WorkHoursSettings
{
    public string TimeZone { get; set; } = "UTC";

    public List<int> Days { get; set; } = [1, 2, 3, 4, 5];

    public string Start { get; set; } = "09:00";

    public string End { get; set; } = "17:00";
}
