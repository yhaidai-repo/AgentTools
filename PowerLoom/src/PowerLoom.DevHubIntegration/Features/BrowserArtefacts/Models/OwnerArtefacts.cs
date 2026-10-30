namespace PowerLoom.DevHubIntegration.Features.BrowserArtefacts.Models;

// One owner's recordings folder as the browser service lists it: PowerLoom's runs are `powerloom-run-<id>`.
public sealed record OwnerArtefacts(string Owner, long Bytes, DateTimeOffset ModifiedAt);
