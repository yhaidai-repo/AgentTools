using System.Text;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Attachments.Models;
using PowerLoom.Infrastructure.Text;

namespace PowerLoom.Infrastructure.Attachments;

// Converts an upload into the text agents read (null for an image, and for any file that is not text). Every reason a file can't be used is
// returned, never swallowed. A file of a type with no reader is read when it is plain text (e.g. an EDI response, JSON, a log), user decision
// 2026-10-15; any other (an archive, a program, a document of another type) is not refused: it is stored as bytes with no text, to be copied into
// the sandbox and inspected there (user decision 2026-11-15). Only an empty file and one over the size limit are refused.
public static class AttachmentText
{
    private static readonly Dictionary<string, Func<byte[], string>> Readers = new()
    {
        [".pdf"] = DocumentText.Pdf,
        [".docx"] = DocumentText.Docx,
        [".xlsx"] = DocumentText.Xlsx,
        [".csv"] = PlainText,
        [".html"] = bytes => HtmlMarkdown.Convert(PlainText(bytes)),
        [".htm"] = bytes => HtmlMarkdown.Convert(PlainText(bytes)),
        [".md"] = PlainText,
        [".markdown"] = PlainText,
        [".txt"] = PlainText,
        [".eml"] = EmlText.Read,
    };

    public static Outcome<ExtractedText> Extract(UploadedFile file)
    {
        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        var problem = Check(file);

        if (problem is not null)
            return Outcome<ExtractedText>.Failure(Problem.Invalid(problem));

        if (AttachmentLimits.ImageExtensions.Contains(extension))
            return Outcome<ExtractedText>.Success(new ExtractedText(null));

        return Readers.TryGetValue(extension, out var reader) ? Read(file, reader) : Outcome<ExtractedText>.Success(new ExtractedText(PlainTextOrNull(file.Bytes)));
    }

    private static string? Check(UploadedFile file)
    {
        if (file.Bytes.Length == 0)
            return $"{file.FileName} is empty.";

        if (file.Bytes.Length > AttachmentLimits.MaxBytes)
            return $"{file.FileName} is larger than {AttachmentLimits.MaxBytes / 1024 / 1024} MB.";

        return null;
    }

    // The text of a file of a type with no reader, or null when it is not text: valid UTF-8 without control characters other than tabs and line
    // breaks (binary formats have both), and not just white space.
    private static string? PlainTextOrNull(byte[] bytes)
    {
        try
        {
            var text = PlainText(bytes);

            return text.Any(IsBinaryControl) || text.Trim().Length == 0 ? null : text.Trim();
        }
        catch (DecoderFallbackException)
        {
            return null;
        }
    }

    private static Outcome<ExtractedText> Read(UploadedFile file, Func<byte[], string> reader)
    {
        try
        {
            var text = reader(file.Bytes).Trim();

            return text.Length == 0
                ? Outcome<ExtractedText>.Failure(Problem.Invalid($"{file.FileName} has no readable text (a scanned PDF or an empty document?)."))
                : Outcome<ExtractedText>.Success(new ExtractedText(text));
        }
        catch (Exception error) when (error is not OutOfMemoryException)
        {
            return Outcome<ExtractedText>.Failure(Problem.Invalid($"{file.FileName} could not be read: {error.Message}"));
        }
    }

    private static bool IsBinaryControl(char character) => char.IsControl(character) && character is not ('\t' or '\n' or '\r' or '\f');

    // Strict UTF-8: a binary file renamed to .txt is rejected instead of being stored as garbage.
    private static string PlainText(byte[] bytes) => new UTF8Encoding(false, throwOnInvalidBytes: true).GetString(bytes);
}
