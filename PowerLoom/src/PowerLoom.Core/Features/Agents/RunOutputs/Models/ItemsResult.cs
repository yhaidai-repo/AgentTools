namespace PowerLoom.Features.Agents.RunOutputs.Models;

// The ids of the items, in order (null for one skipped); `Created` says which are new (an item that joined another has its id too).
public sealed record ItemsResult(List<string?> Ids, List<bool> Created);
