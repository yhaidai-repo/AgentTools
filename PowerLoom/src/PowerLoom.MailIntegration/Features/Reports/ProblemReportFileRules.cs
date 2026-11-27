using MimeKit;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Attachments;
using PowerLoom.Infrastructure.Attachments.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Reports;

// Turns the uploaded files into the report's attachments, or says why one can't be attached.
public static class ProblemReportFileRules
{
    private static readonly string[] MediaTypes = ["image/png", "image/jpeg", "text/plain", "application/json"];

    public static Outcome<List<SentProblemReportFile>> FilesOf(IReadOnlyList<UploadedFile> uploads)
    {
        var problem = TotalProblem(uploads) ?? uploads.Select(UploadProblem).FirstOrDefault(found => found is not null);

        if (problem is not null)
            return Outcome<List<SentProblemReportFile>>.Failure(Problem.Invalid(problem));

        return Outcome<List<SentProblemReportFile>>.Success(uploads.Select(FileOf).ToList());
    }

    private static string? TotalProblem(IReadOnlyList<UploadedFile> uploads)
    {
        if (uploads.Count > ProblemReportLimits.MaxFiles)
            return $"At most {ProblemReportLimits.MaxFiles} files; this report has {uploads.Count}.";

        var bytes = uploads.Sum(upload => (long)upload.Bytes.Length);

        return bytes > AttachmentLimits.MaxBytes ? $"The files are larger than {AttachmentLimits.MaxBytes / 1024 / 1024} MB in all." : null;
    }

    private static string? UploadProblem(UploadedFile upload)
    {
        return NameProblem(upload.FileName) ?? TypeProblem(upload);
    }

    private static string? NameProblem(string name)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Length > ProblemReportLimits.MaxFileNameLength || name.Any(char.IsControl))
            return $"A file needs a name of at most {ProblemReportLimits.MaxFileNameLength} characters on one line.";

        var isReportFile = name.Equals(ProblemReportMail.JsonFileName, StringComparison.OrdinalIgnoreCase);

        return isReportFile ? $"{name} is the report's own file: attach yours under another name." : null;
    }

    private static string? TypeProblem(UploadedFile upload)
    {
        return MediaTypes.Contains(MediaTypeOf(upload)) ? null : $"{upload.FileName}: unsupported file type. Use {string.Join(", ", MediaTypes)}.";
    }

    // Without parameters such as a charset, lower-cased; empty when the upload names no readable type.
    private static string MediaTypeOf(UploadedFile upload)
    {
        return ContentType.TryParse(upload.ContentType, out var type) ? type.MimeType.ToLowerInvariant() : "";
    }

    private static SentProblemReportFile FileOf(UploadedFile upload)
    {
        return new SentProblemReportFile { Id = Guid.CreateVersion7(), Name = upload.FileName, MediaType = MediaTypeOf(upload), Content = upload.Bytes };
    }
}
