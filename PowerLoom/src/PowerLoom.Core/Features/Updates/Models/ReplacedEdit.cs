namespace PowerLoom.Features.Updates.Models;

// One edit of the user's that a newer shipped version replaced: what it was (`Label`), where its old version is kept
// (`Kept`), the Management page that shows it (`Href`, relative to that app) and when it was replaced.
public sealed record ReplacedEdit(string Label, string Kept, string Href, DateTime At);
