namespace PowerLoom.Features.Tasks.SettleTask.Models;

// A named item that another named open task already waits for or asked, so the settling task needs not wait for it as well.
public sealed record RedundantWait(string Id, string ByTask, bool IsAsked);
