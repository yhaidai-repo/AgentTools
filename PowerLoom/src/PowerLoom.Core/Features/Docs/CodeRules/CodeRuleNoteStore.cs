using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Docs.CodeRules;

// The note store of code rules notes, with the check only code rules need: a global rule is never repeated in a repo's note.
public sealed class CodeRuleNoteStore(VaultFiles files, PowerLoomDbContext db, TimeProvider clock) : DocsNoteStore(files, db, clock)
{
    // A rule that an active global rule already says (same instruction and applies-to) is refused, naming that rule: a global rule is never repeated in a repo's note.
    public async Task<Problem?> RepeatedGlobalRuleAsync(string vault, string title, string appliesTo, CancellationToken cancellation)
    {
        var global = await ReadAsync(vault, CodeRulePaths.Of(CodeRuleRender.GlobalScope, null), cancellation);
        var same = global is null ? null : CodeRuleNotes.ActiveSame(CodeRuleParser.Parse(global), title, appliesTo);

        return same is null ? null : Problem.Conflict($"{same.Id} already says this for every repo (\"{same.Title}\", applies to {same.AppliesTo}): a global rule is never repeated in a repo's note. Update {same.Id} if it needs a change, or word this rule so it holds for this repo only.");
    }
}
