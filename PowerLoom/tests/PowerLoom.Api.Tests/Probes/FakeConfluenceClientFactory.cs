using PowerLoom.ConfluenceIntegration.Client;
using PowerLoom.ConfluenceIntegration.Client.Models;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Probes;

// `Configured` false stands for a vault whose Confluence is off or incomplete: no client, the pages become the user's tasks.
public sealed class FakeConfluenceClientFactory : IConfluenceClientFactory
{
    public const string NotConfigured = "Confluence of the vault is off.";

    public FakeConfluenceClient Client { get; } = new();

    public bool Configured { get; set; } = true;

    // The settings the connection test built a client for: the form's values, with the token that applied.
    public ConfluenceSettings? LastChecked { get; private set; }

    public Task<ConfluenceClientResult> CreateAsync(string vault, CancellationToken cancellation)
    {
        return Task.FromResult(Configured ? ConfluenceClientResult.Ready(Client) : ConfluenceClientResult.Unavailable(NotConfigured));
    }

    public IConfluenceClient For(ConfluenceSettings settings)
    {
        LastChecked = settings;

        return Client;
    }
}
