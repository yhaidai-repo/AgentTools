namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// What a received file downloads as: the type the mail named only when the file's extension agrees with it, plain bytes otherwise.
public static class ReceivedFileTypes
{
    public const string PlainBytes = "application/octet-stream";

    private static readonly Dictionary<string, string[]> Extensions = new(StringComparer.Ordinal)
    {
        ["image/png"] = [".png"],
        ["image/jpeg"] = [".jpg", ".jpeg"],
        ["text/plain"] = [".txt", ".log"],
        ["application/json"] = [".json"],
    };

    public static string DownloadTypeOf(string name, string mediaType)
    {
        var isAgreed = Extensions.TryGetValue(mediaType, out var extensions) && extensions.Contains(Path.GetExtension(name), StringComparer.OrdinalIgnoreCase);

        return isAgreed ? mediaType : PlainBytes;
    }
}
