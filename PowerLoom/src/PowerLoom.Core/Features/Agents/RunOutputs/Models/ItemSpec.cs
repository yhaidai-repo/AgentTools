using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

// One item to write. `Alias` names it for the outputs after it (`new:<n>` for the n-th created task, `@item.<name>`): PowerLoom puts
// its id wherever the alias stands. `Prefix` and `PbiId` give its id (`<prefix>-<pbi>-<nnn>`, or `<prefix>-<nnn>` without a PBI);
// `Vault` is null for an item of a PBI, which takes the PBI's. `Output` adds its id to the run's outputs. `Waits`, `Flow` and `Attach`
// are the rules of an item that joins a flow's step or the open task of a kind; `UniqueKey` skips the item when its PBI has one with
// that key already; `FlowExecutionId` is the flow execution the item belongs to (its column); `GlobalNumber` numbers an item of a PBI across the app (findings).
public sealed record ItemSpec(
    string? Alias,
    string Prefix,
    int? PbiId,
    string Kind,
    string? Vault,
    string? ParentId,
    string Title,
    string Status,
    string Assignee,
    string? Body,
    JsonElement Data,
    bool Output,
    bool CreatedByRun,
    bool UniqueKey,
    List<string>? Waits,
    ItemFlowSpec? Flow,
    ItemAttachSpec? Attach,
    ItemHandoffSpec? Handoff,
    ItemAutoAnswer? AutoAnswer,
    bool GlobalNumber = false,
    string? FlowExecutionId = null);
