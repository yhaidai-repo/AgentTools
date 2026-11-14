namespace PowerLoom.Features.Docs.Facts.Models;

// The short finding template for a Stale fact: the finding text is made from the fact and the reason; these are the other parts. The fact's own
// reference (`<register path>#<id>`) is always added to the evidence.
public sealed record StaleFactFinding(string Impact, string SuggestedAction, string[]? Evidence = null);
