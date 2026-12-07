namespace PowerLoom.Features.Continue.Models;

// Outdated are the set-up vaults whose setup is older than the chat app's current one.
public sealed record SetUpVaultNames(string[] SetUp, string[] Outdated);
