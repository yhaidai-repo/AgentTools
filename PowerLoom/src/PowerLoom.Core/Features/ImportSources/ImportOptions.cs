namespace PowerLoom.Features.ImportSources;

public sealed class ImportOptions
{
    public const string Section = "Import";

    // The import inbox folder (bind-mounted), where the meetings import's files arrive; empty = the meetings import only reports it.
    public string InboxRoot { get; set; } = "";
}
