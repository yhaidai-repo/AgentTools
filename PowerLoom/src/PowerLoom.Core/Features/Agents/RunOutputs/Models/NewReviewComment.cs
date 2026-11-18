namespace PowerLoom.Features.Agents.RunOutputs.Models;

public sealed record NewReviewComment(string Path, int StartLine, int EndLine, string Severity, string? Category, string Body, string Snippet, int SnippetStartLine);
