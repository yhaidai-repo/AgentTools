using PowerLoom.Api.Tests.Mail;
using PowerLoom.Features.Flows.Engine;

namespace PowerLoom.Api.Tests.Flows;

// What the flow ticker remembers in memory: no database needed.
public sealed class FlowTickLogTests
{
    private const string Execution = "FX-TICK-1";
    private static readonly DateTimeOffset Noon = new(2026, 12, 7, 12, 0, 0, TimeSpan.Zero);

    private readonly ManualTime _time = new(Noon);

    [Fact]
    public void An_execution_this_process_never_advanced_is_due_whatever_its_items_did()
    {
        var log = new FlowTickLog(_time);

        Assert.True(log.IsDue(Execution, null));
        Assert.True(log.IsDue(Execution, Noon.UtcDateTime.AddDays(-30)));
    }

    [Fact]
    public void An_advanced_execution_is_due_only_when_an_item_changed_after_the_advance_began()
    {
        var log = new FlowTickLog(_time);

        log.Advanced(Execution, Noon.UtcDateTime);
        _time.Now = Noon.AddMinutes(1);

        Assert.False(log.IsDue(Execution, null));
        Assert.False(log.IsDue(Execution, Noon.UtcDateTime.AddMinutes(-5)));
        Assert.True(log.IsDue(Execution, Noon.UtcDateTime.AddSeconds(1)));
    }

    [Fact]
    public void A_change_committed_just_before_the_advance_began_still_counts_as_new()
    {
        var log = new FlowTickLog(_time);

        log.Advanced(Execution, Noon.UtcDateTime);

        Assert.True(log.IsDue(Execution, Noon.UtcDateTime.AddSeconds(-10)));
        Assert.False(log.IsDue(Execution, Noon.UtcDateTime.AddSeconds(-40)));
    }

    [Fact]
    public void An_execution_nothing_touched_is_due_again_after_the_forced_interval()
    {
        var log = new FlowTickLog(_time);

        log.Advanced(Execution, Noon.UtcDateTime);
        _time.Now = Noon + FlowTickLog.ForcedAfter - TimeSpan.FromSeconds(1);

        Assert.False(log.IsDue(Execution, Noon.UtcDateTime.AddHours(-1)));

        _time.Now = Noon + FlowTickLog.ForcedAfter;

        Assert.True(log.IsDue(Execution, Noon.UtcDateTime.AddHours(-1)));
    }

    [Fact]
    public void An_older_advance_does_not_replace_a_newer_one_and_a_forgotten_execution_is_unknown_again()
    {
        var log = new FlowTickLog(_time);

        log.Advanced(Execution, Noon.UtcDateTime.AddMinutes(2));
        log.Advanced(Execution, Noon.UtcDateTime);

        Assert.Equal(Noon.UtcDateTime.AddMinutes(2), log.LastAdvanced(Execution));

        log.Forget(Execution);

        Assert.Null(log.LastAdvanced(Execution));
    }

    [Fact]
    public void An_agent_is_dispatched_once_per_minute_and_again_in_the_next_one()
    {
        var log = new FlowTickLog(_time);

        Assert.True(log.TryDispatch("planner"));
        Assert.False(log.TryDispatch("planner"));
        Assert.True(log.TryDispatch("builder"));

        _time.Now = Noon.AddSeconds(59);

        Assert.False(log.TryDispatch("planner"));

        _time.Now = Noon.AddSeconds(60);

        Assert.True(log.TryDispatch("planner"));
    }
}
