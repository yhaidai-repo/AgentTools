using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using PowerLoom.MailIntegration.Features.Reports;
using PowerLoom.MailIntegration.Features.Reports.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// What the author reads of the received reports: the list, one report and its files.
public sealed class ReceivedReportQueries(PowerLoomDbContext db)
{
    // Newest first.
    public async Task<List<ReceivedReportSummary>> ListAsync(string? status, CancellationToken cancellation)
    {
        var rows = ListRows();
        var wanted = string.IsNullOrWhiteSpace(status) ? rows : rows.Where(row => row.Status == status);
        var listed = await wanted.OrderByDescending(row => row.ReceivedAt).ThenByDescending(row => row.Id).ToListAsync(cancellation);

        return listed.Select(SummaryOf).ToList();
    }

    public async Task<Outcome<ReceivedReportDetail>> DetailAsync(Guid id, CancellationToken cancellation)
    {
        var found = await db.Set<ReceivedProblemReport>()
            .AsNoTracking()
            .Where(report => report.Id == id)
            .Select(report => new
            {
                Report = report,
                Files = report.Files.OrderBy(file => file.Name).ThenBy(file => file.Id).Select(file => new ReceivedReportFileSummary(file.Id, file.Name, file.Content.Length)).ToList(),
            })
            .SingleOrDefaultAsync(cancellation);

        if (found is null)
            return Outcome<ReceivedReportDetail>.Failure(NoReport(id));

        return Outcome<ReceivedReportDetail>.Success(DetailOf(found.Report, found.Files));
    }

    public async Task<Outcome<ReceivedReportFileContent>> FileAsync(Guid reportId, Guid fileId, CancellationToken cancellation)
    {
        var file = await db.Set<ReceivedProblemReportFile>()
            .Where(file => file.Id == fileId && file.ReportId == reportId)
            .Select(file => new ReceivedReportFileContent(file.Name, file.MediaType, file.Content))
            .SingleOrDefaultAsync(cancellation);

        if (file is null)
            return Outcome<ReceivedReportFileContent>.Failure(Problem.NotFound($"Report {reportId} has no file {fileId}."));

        return Outcome<ReceivedReportFileContent>.Success(file);
    }

    public static Problem NoReport(Guid id) => Problem.NotFound($"There is no received report {id}.");

    // SQL, because the title is read out of the jsonb report: the rest of the report isn't loaded for a list.
    private IQueryable<ReceivedReportListRow> ListRows()
    {
        return db.Database.SqlQuery<ReceivedReportListRow>($"""
            select id as "Id", sender as "Sender", coalesce(report_json -> 'report' ->> 'title', subject) as "Title", status as "Status", received_at as "ReceivedAt"
            from received_problem_report
            """);
    }

    private static ReceivedReportSummary SummaryOf(ReceivedReportListRow row)
    {
        return new ReceivedReportSummary(row.Id, ProblemReportMail.ReferenceOf(row.Id), row.Sender, row.Title, row.Status, row.ReceivedAt);
    }

    private static ReceivedReportDetail DetailOf(ReceivedProblemReport report, List<ReceivedReportFileSummary> files)
    {
        return new ReceivedReportDetail(
            report.Id,
            ProblemReportMail.ReferenceOf(report.Id),
            report.Sender,
            report.Subject,
            report.Status,
            report.ReceivedAt,
            report.Reason,
            FieldsOf(report.ReportJson),
            files,
            ReportProposalJson.Read(report.Proposal),
            report.ReplyText,
            report.TaskId,
            report.RecordRef,
            report.RepliedAt,
            report.ReplySkippedAt);
    }

    private static ReceivedReportFields? FieldsOf(string? json)
    {
        if (json is null)
            return null;

        var document = JsonSerializer.Deserialize<ProblemReportDocument>(json, ProblemReportJson.Options)!;
        var report = document.Report;

        return new ReceivedReportFields(
            report.Vault,
            report.Actor,
            report.Title,
            ExactChoiceConverter<ProblemKind>.NameOf(report.Kind),
            report.Component,
            ExactChoiceConverter<ProblemSeverity>.NameOf(report.Severity),
            ExactChoiceConverter<ProblemFrequency>.NameOf(report.Frequency),
            report.WhatIDid,
            report.Expected,
            report.Actual,
            report.Steps,
            report.Workaround,
            report.Diagnostics,
            document.Build.Migration,
            document.Build.BuiltAt);
    }
}
