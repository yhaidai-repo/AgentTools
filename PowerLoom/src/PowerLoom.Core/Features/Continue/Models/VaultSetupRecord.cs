namespace PowerLoom.Features.Continue.Models;

// The vault's setting `chatSetup`: per chat app, the setup version its setup chat was last opened with.
public sealed record VaultSetupRecord(Dictionary<string, int> Versions);
