using System.Text.Json;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Attachments.Models;
using PowerLoom.MailIntegration.Features.Reports.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Vaults;

namespace PowerLoom.MailIntegration.Features.Reports;

// Checks a report, stores it as a draft and shows the mail it would be.
public sealed class ProblemReportDrafts(PowerLoomDbContext db, ProblemReportRoutes routes, ProblemReportBuilds builds)
{
    private const int SchemaVersion = 1;

    public async Task<Outcome<ProblemReportDraftSummary>> CreateAsync(string? report, IReadOnlyList<UploadedFile> uploads, CancellationToken cancellation)
    {
        var route = await routes.CurrentAsync(cancellation);

        if (!route.Ok)
            return Refused(route.Problem);

        var content = await ContentOfAsync(report, cancellation);

        if (!content.Ok)
            return Refused(content.Problem);

        var files = ProblemReportFileRules.FilesOf(uploads);

        if (!files.Ok)
            return Refused(files.Problem);

        var draft = await SaveAsync(content.Value, files.Value, cancellation);

        return Outcome<ProblemReportDraftSummary>.Success(PreviewOf(draft, route.Value.To));
    }

    private async Task<Outcome<ProblemReportContent>> ContentOfAsync(string? report, CancellationToken cancellation)
    {
        var content = ProblemReportRules.ContentOf(report);

        if (!content.Ok || await db.VaultExistsAsync(content.Value.Vault, cancellation))
            return content;

        return Outcome<ProblemReportContent>.Failure(Problem.Invalid($"{content.Value.Vault} isn't a vault."));
    }

    private async Task<SentProblemReport> SaveAsync(ProblemReportContent content, List<SentProblemReportFile> files, CancellationToken cancellation)
    {
        var id = Guid.CreateVersion7();
        var document = new ProblemReportDocument(SchemaVersion, id, await builds.CurrentAsync(cancellation), content);
        var draft = new SentProblemReport
        {
            Id = id,
            Vault = content.Vault,
            Actor = content.Actor,
            Title = content.Title,
            ReportJson = JsonSerializer.Serialize(document, ProblemReportJson.Options),
            MailText = ProblemReportText.Render(document),
            Files = files,
        };

        db.Add(draft);
        await db.SaveChangesAsync(cancellation);
        // jsonb rewrites the report's spacing and key order: the preview must show report.json as a send will attach it.
        await db.Entry(draft).ReloadAsync(cancellation);

        return draft;
    }

    private static ProblemReportDraftSummary PreviewOf(SentProblemReport draft, string to)
    {
        var mail = ProblemReportMail.Of(draft, to);
        var files = mail.Files.Select(file => new ProblemReportFileSummary(file.Name, file.Content.Length)).ToList();

        return new ProblemReportDraftSummary(draft.Id, mail.To, mail.Subject, mail.Text, files, draft.CreatedAt + ProblemReportLimits.SendWindow);
    }

    private static Outcome<ProblemReportDraftSummary> Refused(Problem problem) => Outcome<ProblemReportDraftSummary>.Failure(problem);
}
