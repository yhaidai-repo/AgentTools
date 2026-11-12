using System.Text.Json;
using PowerLoom.Infrastructure.OAuth;

namespace PowerLoom.MailIntegration.Features.Connection;

// The account's address from the sign-in's ID token: Google's `email`, Microsoft's `email` or `preferred_username`. A token that can't be
// read is reported, not thrown.
public static class IdTokenAccount
{
    /// <summary>No token = no account (true, null). A token that is not three parts with a JSON payload = false.</summary>
    public static bool TryRead(string? idToken, out string? account)
    {
        account = null;

        if (string.IsNullOrEmpty(idToken))
            return true;

        try
        {
            account = IdTokenClaims.Claim(idToken, "email") ?? IdTokenClaims.Claim(idToken, "preferred_username");

            return true;
        }
        catch (Exception error) when (error is FormatException or JsonException or ArgumentException or InvalidOperationException)
        {
            return false;
        }
    }
}
