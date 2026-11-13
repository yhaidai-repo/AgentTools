using System.Collections.Concurrent;

namespace PowerLoom.MailIntegration.Client;

// Access tokens by mailbox id until shortly before they expire, so a sync run refreshes once, not once per call.
public sealed class MailTokenCache
{
    private static readonly TimeSpan Margin = TimeSpan.FromMinutes(1);

    private readonly ConcurrentDictionary<string, (string Token, DateTime ExpiresAt)> _tokens = new();

    public string? Get(string mailboxId, DateTime now)
    {
        return _tokens.TryGetValue(mailboxId, out var cached) && cached.ExpiresAt - Margin > now ? cached.Token : null;
    }

    public void Set(string mailboxId, string token, DateTime expiresAt) => _tokens[mailboxId] = (token, expiresAt);

    public void Forget(string mailboxId) => _tokens.TryRemove(mailboxId, out _);
}
