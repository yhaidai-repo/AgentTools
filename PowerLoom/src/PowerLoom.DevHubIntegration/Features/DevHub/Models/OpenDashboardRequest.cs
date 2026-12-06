namespace PowerLoom.DevHubIntegration.Features.DevHub.Models;

// POST /api/vaults/{vault}/devhub/dashboard: the DevHub project whose stack's dashboard to open.
public sealed record OpenDashboardRequest(string Project);
