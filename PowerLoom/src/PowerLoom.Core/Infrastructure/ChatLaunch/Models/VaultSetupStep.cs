namespace PowerLoom.Infrastructure.ChatLaunch.Models;

// One prompt step of a vault's setup chat, with the setup version that added or changed it.
public sealed record VaultSetupStep(int Since, string Text);
