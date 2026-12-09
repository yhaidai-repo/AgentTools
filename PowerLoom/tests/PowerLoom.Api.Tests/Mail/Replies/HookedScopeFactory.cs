using Microsoft.Extensions.DependencyInjection;

namespace PowerLoom.Api.Tests.Mail.Replies;

// A scope factory that runs a hook when its Nth scope is opened: the way a test reaches the moment between two claims.
internal sealed class HookedScopeFactory(IServiceScopeFactory inner, int hookedCall, Action hook) : IServiceScopeFactory
{
    private int _calls;

    public IServiceScope CreateScope()
    {
        if (Interlocked.Increment(ref _calls) == hookedCall)
            hook();

        return inner.CreateScope();
    }
}
