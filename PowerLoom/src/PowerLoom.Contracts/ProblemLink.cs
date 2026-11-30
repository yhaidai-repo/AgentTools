namespace PowerLoom.Contracts;

// A page the user can open to settle a problem (for example the Google Cloud page that turns an API on).
public sealed record ProblemLink(string Url, string Label);
