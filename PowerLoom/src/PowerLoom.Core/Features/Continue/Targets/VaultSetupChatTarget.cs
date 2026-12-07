using PowerLoom.Contracts;
using PowerLoom.Features.Continue.Models;
using PowerLoom.Infrastructure.ChatLaunch;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Vaults;

namespace PowerLoom.Features.Continue.Targets;

// "Configure with <agent>" after a vault was added (user decision 2026-10-06): the chat runs on the PC and adds what
// its app needs there. The launcher says what. On a vault set up by an older version the chat gets only what is new.
public sealed class VaultSetupChatTarget(PowerLoomDbContext db, HostPaths hostPaths, SetUpVaults setUpVaults) : IChatTarget
{
    public ChatKind Kind => ChatKind.Vault;

    public async Task<Outcome<ChatBrief>> BriefAsync(string id, IChatLauncher launcher, CancellationToken cancellation)
    {
        if (!await db.VaultExistsAsync(id, cancellation))
            return Outcome<ChatBrief>.Failure(Problem.NotFound($"{id} isn't a vault."));

        if (hostPaths.AgentTools is null)
            return Outcome<ChatBrief>.Failure(Problem.Invalid("Set AGENTTOOLS_PATH in .env: the folder with VaultUsage and VaultCapture on the PC."));

        var folder = hostPaths.ChatFolder(id);
        var outdatedVersion = await setUpVaults.OutdatedVersionAsync(id, launcher, cancellation);
        var steps = StepsFor(launcher, folder, hostPaths.AgentTools, outdatedVersion).Select((step, index) => $"{index + 1}. {step}");
        var earlier = outdatedVersion is null ? "" : " This vault was set up before: these are the steps that are new since then.";

        return Outcome<ChatBrief>.Success(ChatBrief.For(id, $"Configure the vault {id} for {launcher.Label}") with
        {
            Ending = $"Do the Setup steps below. Then read {folder}/AGENTS.md and tell me in a few lines what you changed on this PC and what the vault's rules ask of you.",
            Sections = [new ChatSection("Setup", $"The vault's folder is {folder}; PowerLoom's tools (VaultUsage, VaultCapture, VaultLint) are in {hostPaths.AgentTools}.{earlier}\n\n{string.Join("\n", steps)}")],
        });
    }

    // Recorded when the chat opens: PowerLoom can't see what the chat does on the PC. "Reconfigure" gives every step again.
    public Task OpenedAsync(string id, IChatLauncher launcher, CancellationToken cancellation) => setUpVaults.RecordAsync(id, launcher, cancellation);

    private static IEnumerable<string> StepsFor(IChatLauncher launcher, string folder, string agentTools, int? outdatedVersion)
    {
        var appSteps = launcher.VaultSetupSteps(folder, agentTools)
            .Where(step => outdatedVersion is null || step.Since > outdatedVersion)
            .Select(step => step.Text);
        var steps = appSteps.Append(RulesCleanupStep(folder, agentTools));

        return outdatedVersion is null ? steps.Append(ObsidianStep(folder)) : steps;
    }

    // AGENTS.md is the user's, so PowerLoom's updates never rewrite it; older vaults still repeat what POWERLOOM.md owns.
    private static string RulesCleanupStep(string folder, string agentTools) =>
        $"Compare {folder}/AGENTS.md with {agentTools}/PowerLoom/templates/vault/AGENTS.md. Offer to remove the blocks the template no longer has because \"Vault notes PowerLoom reads\" in {folder}/POWERLOOM.md now owns them (the draft template, the record layout with its closing rules, the WWW format), leaving the template's pointer in their place. Keep every edit that is this vault's own. Show me the diff and write only after my yes; if there is nothing to remove, say so.";

    private static string ObsidianStep(string folder) =>
        $"Check that {folder} has an .obsidian folder (open it in Obsidian once if not): the tools recognise a vault by it.";
}
