namespace PowerLoom.MailIntegration.Settings;

// Where the records of approved problem reports go, for the whole PowerLoom (global key `problemReportRecords`): the project of the
// vault the report's task is in. Only the author's install receives reports. No project is named in code.
public sealed class ProblemReportRecordsSetting
{
    public const string Key = "problemReportRecords";

    public string Project { get; set; } = "";
}
