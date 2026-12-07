using PowerLoom.Contracts;
using PowerLoom.Features.Continue.Models;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Infrastructure.ChatLaunch;
using PowerLoom.Infrastructure.ChatLaunch.Models;

namespace PowerLoom.Features.Continue;

// One flow for every kind: the launcher, the kind's brief, the chat note written into the vault's backlog, the link.
public sealed class ChatOpener(IEnumerable<IChatTarget> targets, ChatLaunchers launchers, BacklogFiles backlog, BacklogRootCheck root, HostPaths hostPaths, TimeProvider clock, DesktopConversationCatalog catalog)
{
    public async Task<Outcome<ChatLink>> OpenAsync(OpenChatRequest request, CancellationToken cancellation)
    {
        var (kind, id) = (request.Kind, request.Id);
        var launcher = await launchers.CurrentAsync(cancellation);

        if (!launcher.Ok)
            return Outcome<ChatLink>.Failure(launcher.Problem);

        if (request.Destination is { } destination)
        {
            if (kind is ChatKind.Vault)
                return Outcome<ChatLink>.Failure(Problem.Invalid("Vault configuration starts in a new chat."));

            if (destination.Launcher != launcher.Value.Id)
                return Outcome<ChatLink>.Failure(Problem.Conflict("The chat app changed. Reload the conversation list and choose again."));

            var choices = await catalog.ReadAsync(launcher.Value.Id, cancellation);

            if (!choices.Ok)
                return Outcome<ChatLink>.Failure(choices.Problem);

            if (!choices.Value.Any(chat => chat.Id == destination.ConversationId))
                return Outcome<ChatLink>.Failure(Problem.NotFound("That conversation is no longer available. Reload the list and choose again."));
        }

        var target = targets.SingleOrDefault(target => target.Kind == kind);

        if (target is null || string.IsNullOrWhiteSpace(id))
            return Outcome<ChatLink>.Failure(Problem.Invalid("Choose a valid chat target."));
        var brief = await target.BriefAsync(id, launcher.Value, cancellation);

        if (!brief.Ok)
            return Outcome<ChatLink>.Failure(brief.Problem);

        var mounted = await root.ForWritingAsync(brief.Value.Vault, cancellation);

        if (!mounted.Ok)
            return Outcome<ChatLink>.Failure(mounted.Problem);

        var briefed = WithHandoff(brief.Value, request.Handoff);
        var handoff = await HandoffAsync(briefed, kind, id, launcher.Value.Label, request.Destination is not null, cancellation);
        var launch = launcher.Value.Open(RequestFor(briefed, handoff) with { Destination = request.Destination });

        if (!launch.Ok)
            return Outcome<ChatLink>.Failure(launch.Problem);

        await target.OpenedAsync(id, launcher.Value, cancellation);

        return Outcome<ChatLink>.Success(new ChatLink(launch.Value.Url, launch.Value.ClipboardText));
    }

    // The hand-off the item came with goes first among the sections: it says where the work stands.
    private static ChatBrief WithHandoff(ChatBrief brief, string? handoff) =>
        string.IsNullOrWhiteSpace(handoff) ? brief : brief with { Sections = [new ChatSection(ChatNote.HandoffHeading, handoff), .. brief.Sections] };

    private async Task<ChatHandoff> HandoffAsync(ChatBrief brief, ChatKind kind, string id, string label, bool existingChat, CancellationToken cancellation)
    {
        var notePath = BacklogPaths.ChatNotePath(ChatNote.KindLabel(kind), id);
        var existing = await backlog.ReadTextAsync(brief.Vault, notePath, cancellation);

        // The item owns this note. Choosing another conversation must not rewrite it; create it once if missing.
        if (existingChat && existing is not null)
            return new ChatHandoff(hostPaths.BacklogPath(brief.Vault, notePath), ChatNote.ShortVersion(existing));

        var text = ChatNote.Render(brief, kind, id, label, ChatNote.NotesSectionOf(existing), DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime));

        await backlog.WriteTextAsync(brief.Vault, notePath, text, cancellation);

        return new ChatHandoff(hostPaths.BacklogPath(brief.Vault, notePath), ChatNote.ShortVersion(text));
    }

    // One prompt for every kind: the folders to add and the note, which holds the rest.
    private ChatRequest RequestFor(ChatBrief brief, ChatHandoff handoff)
    {
        var folders = hostPaths.RepoPaths(brief.Repos).Concat(brief.ExtraFolders).ToList();

        return new ChatRequest(brief.Title, [], hostPaths.ChatFolder(brief.Vault), folders, [], handoff);
    }
}
