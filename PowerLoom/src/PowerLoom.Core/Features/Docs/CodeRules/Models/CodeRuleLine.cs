namespace PowerLoom.Features.Docs.CodeRules.Models;

// One line of a note with where it sits, so a record can be cut out as written: `End` is after the line's terminator, and `Fenced` is
// true for a fence line and every line inside a fenced block (a heading in code is no heading).
public sealed record CodeRuleLine(string Text, int Start, int End, bool Fenced);
