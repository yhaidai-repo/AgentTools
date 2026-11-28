namespace PowerLoom.Features.ImportSources.SourceSettings.Models;

public sealed record SourceSettingsRequest(bool Enabled, string Cron, int MaxItemsPerRun);
