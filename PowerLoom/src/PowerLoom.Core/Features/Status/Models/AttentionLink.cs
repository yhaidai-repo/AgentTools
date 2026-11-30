namespace PowerLoom.Features.Status.Models;

// A page of the Management app (`Href`, relative to it) an attention item points to.
public sealed record AttentionLink(string Label, string Href);
