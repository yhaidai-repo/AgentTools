namespace PowerLoom.DevHubIntegration.Features.DevHub.Models;

// A stack's Aspire dashboard login link, its token included (DevHub's GET /stack/dashboard).
public sealed record DevHubDashboard(string Url);
