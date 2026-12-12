namespace PowerLoom.Features.Agents.Dispatch.Models;

// How a dispatch that checked its share of the open tasks goes on in the next message: after the last task it checked, and with the part of the
// batch it has left to start.
public sealed record DispatchResume(OpenTaskKey After, int Room);
