using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Google;

namespace PowerLoom.GoogleDriveIntegration.Client;

// Google's refusal as the expected failure a page shows: its plain sentence, and an "Enable it" link when Google named the page.
public static class GoogleProblems
{
    public static Problem Invalid(GoogleRequestException error)
    {
        var link = error.ActivationUrl is null ? null : new ProblemLink(error.ActivationUrl, "Enable it");

        return new Problem(400, error.Message, link);
    }
}
