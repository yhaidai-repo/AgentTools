namespace PowerLoom.Features.Docs.CodeRules.Models;

// A rule's sample: what to do (a few lines of code in `Language`) and, when it helps, what not to do.
public sealed record CodeRuleExampleRequest(string Language, string Do, string? Dont);
