namespace PowerLoom.Domain.Tasks.Models;

// What an Auto orchestrated flow's Coordinator did to an open item of its execution: the item, the action (answer, dismiss, rerun) and the
// task that raised it (the item's own id for a task it re-ran). The caps per execution and per raising task are counted from these.
public sealed record CoordinatorAction(string ItemId, string Action, string RaisedBy);
