using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.Reports;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// Reads and saves where the records of approved reports go. The project is needed once a report is approved with a record of its own
// (ReportRecordWriting); the vault is the one the report's task is in.
public sealed class ProblemReportRecordSettings(PowerLoomDbContext db)
{
    public async Task<ProblemReportRecordsSetting> ReadAsync(CancellationToken cancellation)
    {
        return await GlobalSettings.ReadAsync<ProblemReportRecordsSetting>(db, ProblemReportRecordsSetting.Key, cancellation) ?? new ProblemReportRecordsSetting();
    }

    public async Task<Outcome<ProblemReportRecordsSetting>> SaveAsync(SaveRecordSettingsRequest request, CancellationToken cancellation)
    {
        var settings = new ProblemReportRecordsSetting { Project = request.Project?.Trim() ?? "" };
        var problem = ProjectProblem(settings.Project);

        if (problem is not null)
            return Outcome<ProblemReportRecordsSetting>.Failure(Problem.Invalid(problem));

        await GlobalSettings.SaveAsync(db, ProblemReportRecordsSetting.Key, settings, cancellation);

        return Outcome<ProblemReportRecordsSetting>.Success(settings);
    }

    private static string? ProjectProblem(string project)
    {
        var isOneLine = project.Length <= ProblemReportLimits.MaxNameLength && !project.Any(char.IsControl);

        return isOneLine ? null : $"The project is one line of at most {ProblemReportLimits.MaxNameLength} characters.";
    }
}
