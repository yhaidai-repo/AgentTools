namespace PowerLoom.Features.Status.Models;

// An outside system: its component id, the runner's tool node that reads it, and the data access kinds it covers.
public sealed record OutsideComponent(string Component, string Tool, string[] Kinds);
