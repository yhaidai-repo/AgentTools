using PowerLoom.Infrastructure.Attachments.Models;

namespace PowerLoom.Features.Flows.Models;

// The files a New mail task carries (internal): the mail as `.eml` first, then each attachment of the mail that PowerLoom can store.
// `Skipped`: what could not be attached and why (the task says so, so nothing goes missing silently). `Eml`: the stored copy of the mail
// itself, for an intake that reads it (null when the copy is gone).
public sealed record MailTaskFiles(IReadOnlyList<UploadedFile> Files, IReadOnlyList<string> Skipped, byte[]? Eml = null);
