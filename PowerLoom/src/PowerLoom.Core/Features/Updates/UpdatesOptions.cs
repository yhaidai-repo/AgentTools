namespace PowerLoom.Features.Updates;

public sealed class UpdatesOptions
{
    public const string Section = "Updates";

    // The host updater's key (.env UPDATER_TOKEN, given to this API only): only the updater reports checks and progress.
    public string Token { get; set; } = "";
}
