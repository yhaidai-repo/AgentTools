using PowerLoom.Contracts;
using PowerLoom.Infrastructure.ChatLaunch;
using PowerLoom.Infrastructure.ChatLaunch.Models;

namespace PowerLoom.Api.Tests.Probes;

// A chat app whose setup got a step that needs the person after the vault was set up.
public sealed class NewerSetupLauncher : IChatLauncher
{
    public string Id => "newer-setup-app";

    public string Label => "Newer";

    public int SetupVersion => 2;

    public Outcome<OpenedChat> Open(ChatRequest request) => throw new NotSupportedException();

    public IReadOnlyList<VaultSetupStep> VaultSetupSteps(string vaultFolder, string agentTools) => [new(2, "Allow it in the app.")];

    public bool IsVaultSetUp(string vaultFolder) => true;
}
