using PowerLoom.Contracts;
using PowerLoom.Features.Docs.Facts;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// A report is approved, dismissed and answered only by a person on the Problem reports page. Every holder of the service token
// can call these, so the caller says who it acts for, as for a fact proposal (FactProposalGuard).
public static class ReportDecisionGuard
{
    private const string PersonOnly = "Only a person decides on a problem report, on the Problem reports page.";

    public static Problem? ProblemOf(string? actor)
    {
        return actor == FactProposalGuard.Person ? null : Problem.Forbidden(PersonOnly);
    }
}
