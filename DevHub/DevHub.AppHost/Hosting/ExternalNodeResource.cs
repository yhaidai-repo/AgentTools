namespace DevHub.AppHost.Hosting;

// A deployed instance this AppHost does not start. Its state stays Running because Aspire only
// evaluates health checks for running resources.
internal sealed class ExternalNodeResource(string name) : Resource(name);
