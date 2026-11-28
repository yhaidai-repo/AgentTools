namespace PowerLoom.Features.Cleanup.Models;

// The log retention days as Configuration → Sync saved them (key `operations` of the config table); null = never saved.
public sealed record SavedLogRetention(int? ToolCallRetentionDays = null, int? DataAccessRetentionDays = null, int? UnattributedRunEventDays = null, int? DeadLetterRetentionDays = null);
