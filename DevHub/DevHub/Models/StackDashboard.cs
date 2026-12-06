namespace DevSecrets.DevHub.Models;

// GET /stack/dashboard: the Aspire dashboard's login link, token included. Only DevHub's page and Configuration get it.
public sealed record StackDashboard(string Url);
