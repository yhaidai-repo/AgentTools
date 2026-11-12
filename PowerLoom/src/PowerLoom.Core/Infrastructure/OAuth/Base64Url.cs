namespace PowerLoom.Infrastructure.OAuth;

// Base64url (RFC 4648 §5), as Gmail's raw messages, the sign-ins' PKCE challenge and their ID tokens use it: no padding, - and _ for + and /.
public static class Base64Url
{
    public static string Encode(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public static byte[] Decode(string text)
    {
        var standard = text.Replace('-', '+').Replace('_', '/');

        return Convert.FromBase64String(standard.PadRight(standard.Length + (4 - standard.Length % 4) % 4, '='));
    }
}
