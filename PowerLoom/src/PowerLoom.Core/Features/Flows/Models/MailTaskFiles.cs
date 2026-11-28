using PowerLoom.Infrastructure.Attachments.Models;

namespace PowerLoom.Features.Flows.Models;

// The files a New mail task carries (internal): the mail as `.eml` first, then each attachment of the mail that PowerLoom can store.
// `Skipped`: what could not be attached and why (the task says so, so nothing goes missing silently).
public sealed record MailTaskFiles(IReadOnlyList<UploadedFile> Files, IReadOnlyList<string> Skipped);
