using PowerLoom.AdoIntegration.Client.Models;

namespace PowerLoom.AdoIntegration.Client;

// One client per connection (every vault has its own token); tests swap in a fake.
public interface IAdoClientFactory
{
    IAdoClient For(AdoConnection connection);

    // The same with a retry budget of the caller's own (a check the user waits on can't spend the sync's four attempts).
    IAdoClient For(AdoConnection connection, AdoRetryPolicy retry);
}
