using PowerLoom.ConfluenceIntegration.Client.Models;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.ConfluenceIntegration.Client;

// Tests swap in a fake.
public interface IConfluenceClientFactory
{
    // The vault's Confluence account, read each time; the result says why there is no client when the vault's integration
    // is off or incomplete, so the caller can say so instead of failing every call.
    Task<ConfluenceClientResult> CreateAsync(string vault, CancellationToken cancellation);

    // A client for the settings as they are (the connection test uses the form's values, saved or not).
    IConfluenceClient For(ConfluenceSettings settings);
}
