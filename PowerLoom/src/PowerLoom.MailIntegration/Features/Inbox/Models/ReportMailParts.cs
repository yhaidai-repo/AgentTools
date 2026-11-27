using PowerLoom.Infrastructure.Attachments.Models;

namespace PowerLoom.MailIntegration.Features.Inbox.Models;

// A report mail's attachments: report.json, and the other files as a chat would have uploaded them.
public sealed record ReportMailParts(byte[] ReportJson, List<UploadedFile> Files);
