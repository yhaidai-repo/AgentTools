namespace PowerLoom.Contracts;

// The draft a `vault.newDraft` event is about, as the drafts scan listed it: `Path` is relative to the vault (draft/pos-topic.md). The
// flow's docs task carries the same fields, which is what the tech-writer reads, and `Key` (the draft's identity across renames).
public sealed record SyncTriggerDraft(string Name, string Title, string Project, string Captured, string Source, string Target, string Path, string Key = "");
