namespace PowerLoom.Features.Docs.CodeRules.Models;

// A note's text with one draft handled, and that draft's rule id.
public sealed record AddedCodeRule(string Text, string Id);
