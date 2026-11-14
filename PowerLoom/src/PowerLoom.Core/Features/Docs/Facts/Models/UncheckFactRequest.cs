namespace PowerLoom.Features.Docs.Facts.Models;

// The vault review could not check a due fact: nothing in the register changes, and the review leaves the fact out of its list for a while.
public sealed record UncheckFactRequest(string Path, string Id, string Reasons, long RunId);
