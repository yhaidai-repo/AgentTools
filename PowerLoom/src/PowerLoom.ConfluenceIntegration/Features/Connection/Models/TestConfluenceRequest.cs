namespace PowerLoom.ConfluenceIntegration.Features.Connection.Models;

// What the form holds; an empty token means the saved one. Nothing is saved.
public sealed record TestConfluenceRequest(string Site, string Email, string? ApiToken);
