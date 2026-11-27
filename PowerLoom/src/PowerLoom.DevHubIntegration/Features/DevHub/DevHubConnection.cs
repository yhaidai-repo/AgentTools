using PowerLoom.Contracts;
using PowerLoom.DevHubIntegration.Features.DevHub.Models;
using PowerLoom.DevHubIntegration.Settings;
using PowerLoom.DevHubIntegration.Settings.Models;

namespace PowerLoom.DevHubIntegration.Features.DevHub;

// Settings → DevHub: the vault's switch, DevHub's URL and its token (written once, never read back), each empty while the
// vault uses the DevHub installed with PowerLoom.
public sealed class DevHubConnection(DevHubSettingsStore store)
{
    private const string NoToken = "Enter DevHub's token: the dev-secrets value dev-hub-token (Start-DevHub.ps1 creates it).";

    public async Task<Outcome<EffectiveDevHubSettings>> SaveAsync(string vault, SaveDevHubRequest request, CancellationToken cancellation)
    {
        var changed = Changed(await store.ReadAsync(vault, cancellation), request, store.Effective);

        if (!changed.Ok)
            return Outcome<EffectiveDevHubSettings>.Failure(changed.Problem);

        await store.SaveAsync(vault, changed.Value, cancellation);

        return Outcome<EffectiveDevHubSettings>.Success(store.Effective(changed.Value));
    }

    // The typed URL and token, the vault's for empty fields.
    public async Task<Outcome<DevHubTarget>> TestTargetAsync(string vault, TestDevHubRequest request, CancellationToken cancellation)
    {
        return TargetOf(await store.ReadAsync(vault, cancellation), request, store.Effective);
    }

    public static DevHubSummary SummaryOf(EffectiveDevHubSettings settings) => new(settings.Enabled, settings.Url, settings.Token.Length > 0, settings.BuildUnpushedBranches);

    // The vault's settings after the form's save, or why it is refused. `effective`: what applies to saved settings.
    public static Outcome<DevHubSettings> Changed(DevHubSettings saved, SaveDevHubRequest request, Func<DevHubSettings, EffectiveDevHubSettings> effective)
    {
        var settings = new DevHubSettings
        {
            Enabled = request.Enabled,
            Url = request.UseInstallation ? "" : request.Url?.Trim().TrimEnd('/') ?? "",
            Token = request.UseInstallation ? "" : TokenOrSaved(request.Token, saved.Token),
            BuildUnpushedBranches = request.BuildUnpushedBranches,
        };
        var applying = effective(settings);
        var problem = ProblemOf(applying.Url, applying.Token, request.Enabled);

        if (problem is not null)
            return Outcome<DevHubSettings>.Failure(problem);

        settings.Enabled = SwitchToSave(request.Enabled, applying);

        return Outcome<DevHubSettings>.Success(settings);
    }

    public static Outcome<DevHubTarget> TargetOf(DevHubSettings saved, TestDevHubRequest request, Func<DevHubSettings, EffectiveDevHubSettings> effective)
    {
        var typed = new DevHubSettings
        {
            Url = string.IsNullOrWhiteSpace(request.Url) ? saved.Url : request.Url.Trim(),
            Token = TokenOrSaved(request.Token, saved.Token),
        };
        var target = effective(typed);
        var problem = ProblemOf(target.Url, target.Token, enabled: true);

        return problem is null ? Outcome<DevHubTarget>.Success(new DevHubTarget(target.Url, target.Token)) : Outcome<DevHubTarget>.Failure(problem);
    }

    // Switched on while using the installation is not saved: such a vault is off again once DevHub is uninstalled.
    private static bool? SwitchToSave(bool enabled, EffectiveDevHubSettings applying) => enabled && applying.UsesInstallation ? null : enabled;

    private static string TokenOrSaved(string? token, string saved) => string.IsNullOrWhiteSpace(token) ? saved : token.Trim();

    // A switched-on vault needs a token: without one DevHub refuses every call.
    private static Problem? ProblemOf(string url, string token, bool enabled)
    {
        if (!IsHttpUrl(url))
            return Problem.Invalid($"Not an http(s) URL: {url}. DevHub is {DevHubSettings.DefaultUrl} from the agent-runner.");

        return enabled && token.Length == 0 ? Problem.Invalid(NoToken) : null;
    }

    private static bool IsHttpUrl(string url) => Uri.TryCreate(url, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps);
}
