namespace PowerLoom.Features.Docs.Facts.Models;

// The vault review marks a fact Stale: the register note, the fact id and the reason it no longer holds, and the finding the same call
// raises for the user to fix or retire the fact (so a Stale fact never lacks one). `ExpectedStatus` (the review sends Current) makes a
// fact another run already changed a conflict; `TaskId` and `RunId` say which review task and run found it.
public sealed record MarkFactStaleRequest(string Path, string Id, string Reason, StaleFactFinding Finding, string? ExpectedStatus = null, long? RunId = null, string? TaskId = null);
