namespace PowerLoom.Features.Docs.TestCases.Models;

// A `### CASE-nnn <title>` record of a note: its status (Draft, Active, Retired), origin (agent, hand, ado), text, `Last result` line value,
// the run's identity marker when it has one, and the record as written (heading included).
public sealed record TestCaseRecord(string Id, string Status, string Origin, TestCaseText Content, string LastResult, string? Identity, string Text);
