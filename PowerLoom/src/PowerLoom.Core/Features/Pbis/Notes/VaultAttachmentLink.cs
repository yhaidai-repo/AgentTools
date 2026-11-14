using PowerLoom.Infrastructure.Attachments;
using PowerLoom.Infrastructure.Backlog;

namespace PowerLoom.Features.Pbis.Notes;

// How a note refers to an upload: a [[link]] to the file in the vault, or, for a file that is not copied there, a line naming it with its size and
// where to download it in the web app.
public static class VaultAttachmentLink
{
    public static string Of(int id, string fileName, int sizeBytes, int? pbiId, string? itemId, string? vaultPath)
    {
        var name = vaultPath is null ? BacklogTree.AttachmentFileName(id, fileName) : vaultPath[(vaultPath.LastIndexOf('/') + 1)..];

        return vaultPath is not null || AttachmentLimits.IsWrittenToVault(fileName) ? $"[[{name}]]" : $"{name} ({SizeText(sizeBytes)}): not copied to the vault, download it in the web app: {DownloadPath(id, pbiId, itemId)}";
    }

    private static string DownloadPath(int id, int? pbiId, string? itemId) => pbiId is not null ? $"/pbis/{pbiId}/attachments/{id}" : $"/tasks/{Uri.EscapeDataString(itemId ?? "")}/attachments/{id}";

    private static string SizeText(int bytes)
    {
        if (bytes >= 1024 * 1024)
            return $"{bytes / 1024.0 / 1024:0.0} MB";

        return bytes >= 1024 ? $"{bytes / 1024.0:0.0} KB" : $"{bytes} bytes";
    }
}
