using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using PowerLoom.Contracts;

namespace PowerLoom.Features.Updates;

// The check and progress reports change what the popup tells every user, so they need the host updater's key: other
// containers on PowerLoom's network don't have it.
public sealed class UpdaterToken(IOptions<UpdatesOptions> options)
{
    public const string Header = "X-PowerLoom-Updater-Token";

    public Problem? Refusal(string? token)
    {
        var expected = options.Value.Token;

        if (string.IsNullOrWhiteSpace(expected))
            return Problem.Unauthorized("The updater token isn't set: run scripts/Register-UpdateTask.ps1, then redeploy the API.");

        return Matches(expected, token) ? null : Problem.Unauthorized("The updater token is missing or wrong.");
    }

    private static bool Matches(string expected, string? token)
    {
        return token is not null && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(expected), Encoding.UTF8.GetBytes(token));
    }
}
