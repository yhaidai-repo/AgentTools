namespace PowerLoom.Infrastructure.VaultCapture.Models;

// One draft waiting in a vault's draft folder, as VaultCapture's `drafts` command lists it. `Path` is relative to the
// vault (e.g. draft/pos-topic.md); `Preferred` marks a draft whose source starts with the preferred prefix. `CaptureId` is the GUID VaultCapture wrote into the draft's front matter when it created it (kept on append), empty for a draft written without one.
public sealed record VaultDraft(string Name, string Title, string Project, string Captured, string Source, string Target, string Path, bool Preferred, string CaptureId = "");
