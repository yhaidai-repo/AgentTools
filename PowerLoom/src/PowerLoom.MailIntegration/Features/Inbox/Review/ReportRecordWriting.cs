using PowerLoom.Contracts;
using PowerLoom.Features.Docs.Records;
using PowerLoom.Features.Docs.Records.Models;
using PowerLoom.Infrastructure.VaultScan;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using PowerLoom.MailIntegration.Features.Reports;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Vaults;
using WwwRecords = PowerLoom.Features.Docs.Records.WwwRecords;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// Writes the record the author approved, into the vault of the report's task and the project the records setting names. A duplicate
// only keeps the id it repeats, and `none` records nothing.
public sealed class ReportRecordWriting(ChatRecords registers, WwwRecords wwwRecords, ProblemReportRecordSettings settings, PowerLoomDbContext db)
{
    // A problem report is the reporter's complaint, so its What-went-wrong record is one (coordinator decision 2026-11-27).
    private const string WwwKind = "complaint";

    private const string NoProject = "Set the project the records of problem reports go to first (Settings, problem report records).";
    private const string NoVault = "This report's task is gone, so the vault its record goes to is unknown.";

    public async Task<Outcome<WrittenRecord>> WriteAsync(ReportToApprove report, ReportProposal record, CancellationToken cancellation)
    {
        return record.Type switch
        {
            ReportRecordTypes.Duplicate => Written(record.DuplicateOf!.Trim()),
            ReportRecordTypes.None => Written(null),
            _ => await WriteToVaultAsync(report, record, cancellation),
        };
    }

    private async Task<Outcome<WrittenRecord>> WriteToVaultAsync(ReportToApprove report, ReportProposal record, CancellationToken cancellation)
    {
        var target = await TargetAsync(report, cancellation);

        if (!target.Ok)
            return Outcome<WrittenRecord>.Failure(target.Problem);

        if (record.Type == ReportRecordTypes.Www)
            return await WriteWwwAsync(target.Value, report, record, cancellation);

        return await WriteRegisterAsync(target.Value, report, record, cancellation);
    }

    private async Task<Outcome<RecordTarget>> TargetAsync(ReportToApprove report, CancellationToken cancellation)
    {
        var project = (await settings.ReadAsync(cancellation)).Project;

        if (project.Length == 0)
            return Outcome<RecordTarget>.Failure(Problem.Conflict(NoProject));

        var isVault = report.Vault is not null && await db.VaultExistsAsync(report.Vault, cancellation);

        return isVault ? Outcome<RecordTarget>.Success(new RecordTarget(report.Vault!, project)) : Outcome<RecordTarget>.Failure(Problem.Conflict(NoVault));
    }

    private async Task<Outcome<WrittenRecord>> WriteRegisterAsync(RecordTarget target, ReportToApprove report, ReportProposal record, CancellationToken cancellation)
    {
        var kind = record.Type == ReportRecordTypes.Issue ? MaintenanceRecords.Issues : MaintenanceRecords.Questions;
        var text = $"{record.Text!.Trim()} (From problem report {ProblemReportMail.ReferenceOf(report.Id)} by {report.Sender}.)";
        var request = new AddRegisterRecordRequest(target.Project, kind, record.Title!.Trim(), text, record.Default, record.Options, null, null, null);
        var added = await registers.AddRegisterRecordAsync(target.Vault, request, cancellation);

        return added.Ok ? Written(added.Value.Id) : Outcome<WrittenRecord>.Failure(added.Problem);
    }

    // The log's WWW-nnn id is given later, when the vault's queue writes the log: the report keeps the stored record's id.
    private async Task<Outcome<WrittenRecord>> WriteWwwAsync(RecordTarget target, ReportToApprove report, ReportProposal record, CancellationToken cancellation)
    {
        var source = $"problem report {ProblemReportMail.ReferenceOf(report.Id)}";
        var request = new CreateWwwRecordRequest(record.Title!, WwwKind, target.Project, record.Planned!, record.Happened!, record.Fault ?? "", null, null, null, null, source);
        var added = await wwwRecords.AddAsync(target.Vault, request, cancellation);

        return added.Ok ? Written($"www-record {added.Value.Id}") : Outcome<WrittenRecord>.Failure(added.Problem);
    }

    private static Outcome<WrittenRecord> Written(string? reference) => Outcome<WrittenRecord>.Success(new WrittenRecord(reference));
}
