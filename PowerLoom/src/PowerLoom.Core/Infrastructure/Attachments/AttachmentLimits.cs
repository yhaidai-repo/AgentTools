namespace PowerLoom.Infrastructure.Attachments;

public static class AttachmentLimits
{
    public const int MaxBytes = 20 * 1024 * 1024;

    // Files agents read as text. Images and every other type are accepted too, up to MaxBytes, but stored only: as bytes with no text (a file to
    // inspect in the sandbox, not to read).
    public static readonly string[] ReadableExtensions = [".pdf", ".docx", ".xlsx", ".csv", ".html", ".htm", ".md", ".markdown", ".txt", ".eml"];
    public static readonly string[] ImageExtensions = [".png", ".jpg", ".jpeg", ".gif", ".webp"];

    // Only these reach the backlog vault, a folder on the person's own disk that Obsidian links to: a mailed program or shortcut kept under its extension would
    // sit there with no Mark-of-the-Web. Every other type stays in the database, to download in the web app or inspect in the sandbox.
    public static bool IsWrittenToVault(string fileName)
    {
        var extension = Path.GetExtension(fileName).ToLowerInvariant();

        return ReadableExtensions.Contains(extension) || ImageExtensions.Contains(extension);
    }
}
