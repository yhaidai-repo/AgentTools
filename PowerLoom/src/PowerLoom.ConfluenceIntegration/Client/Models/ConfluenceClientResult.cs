namespace PowerLoom.ConfluenceIntegration.Client.Models;

// A client for the vault, or the reason there is none (off or incomplete): an expected answer, not an error.
public sealed record ConfluenceClientResult(IConfluenceClient? Client, string? Problem)
{
    public static ConfluenceClientResult Ready(IConfluenceClient client) => new(client, null);

    public static ConfluenceClientResult Unavailable(string problem) => new(null, problem);
}
