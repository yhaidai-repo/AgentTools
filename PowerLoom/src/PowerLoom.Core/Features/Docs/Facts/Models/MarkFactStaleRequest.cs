namespace PowerLoom.Features.Docs.Facts.Models;

// The vault review marks a fact Stale: the register note, the fact id and the reason it no longer holds.
public sealed record MarkFactStaleRequest(string Path, string Id, string Reason);
