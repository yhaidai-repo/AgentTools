using System.Security.Cryptography;
using System.Text;

namespace PowerLoom.Infrastructure.ServiceToken;

public static class TokenHash
{
    // Hashing first makes the comparison constant-time whatever the lengths.
    public static byte[] Of(string value)
    {
        return value.Length == 0 ? [] : SHA256.HashData(Encoding.UTF8.GetBytes(value));
    }

    public static bool Matches(string value, byte[] expectedHash)
    {
        return expectedHash.Length > 0 && CryptographicOperations.FixedTimeEquals(Of(value), expectedHash);
    }
}
