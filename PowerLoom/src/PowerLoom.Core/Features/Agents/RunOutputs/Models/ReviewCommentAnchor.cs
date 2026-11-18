namespace PowerLoom.Features.Agents.RunOutputs.Models;

public sealed record ReviewCommentAnchor(string Commit, int StartLine, int EndLine, string Snippet, int SnippetStartLine);
