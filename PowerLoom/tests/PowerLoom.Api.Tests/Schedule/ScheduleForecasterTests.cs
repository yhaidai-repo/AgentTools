using PowerLoom.Features.Schedule;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Features.Vaults.WorkHours.Models;
using static PowerLoom.Api.Tests.Schedule.ForecastData;

namespace PowerLoom.Api.Tests.Schedule;

public sealed class ScheduleForecasterTests
{
    [Fact]
    public void Items_go_by_priority_then_current_sprint_backlog_order_and_age()
    {
        var work = Stage("implement", userHours: 1);
        var youngest = Pbi(6, work);
        var older = Pbi(5, work);
        var backlog = Pbi(4, work) with { BacklogPriority = 10 };
        var sprint = Pbi(3, work) with { InCurrentSprint = true, BacklogPriority = 99 };
        var second = Pbi(2, work) with { Priority = 2, InCurrentSprint = true };
        var first = Pbi(1, work) with { Priority = 1 };

        var forecast = Run(Input(youngest, older, backlog, sprint, second, first));

        Assert.Equal(new int?[] { 1, 2, 3, 4, 5, 6 }, forecast.Slots.Select(slot => slot.PbiId));
    }

    [Fact]
    public void Agent_work_takes_the_first_free_lane_at_any_time()
    {
        var saturday = Utc(28, 2);
        var work = Stage("implement", agentHours: 2);
        var input = Input(Pbi(1, work), Pbi(2, work), Pbi(3, work)) with { Lanes = 2 };

        var forecast = Run(input, saturday);

        Assert.Equal([(saturday, saturday.AddHours(2))], TimesOf(forecast, 1, SlotKinds.Agent));
        Assert.Equal([(saturday, saturday.AddHours(2))], TimesOf(forecast, 2, SlotKinds.Agent));
        Assert.Equal([(saturday.AddHours(2), saturday.AddHours(4))], TimesOf(forecast, 3, SlotKinds.Agent));
    }

    [Fact]
    public void The_users_part_follows_the_agents_and_the_next_stage_follows_both()
    {
        var item = Pbi(1, Stage("test", agentHours: 1), Stage("implement", agentHours: 2, userHours: 1));

        var forecast = Run(Input(item));

        Assert.Equal(
            [("implement", "agent", Utc(27, 8), Utc(27, 10)), ("implement", "user", Utc(27, 10), Utc(27, 11)), ("test", "agent", Utc(27, 11), Utc(27, 12))],
            forecast.Slots.Select(slot => (slot.Stage, slot.Kind, slot.StartsAt, slot.EndsAt)));
    }

    [Fact]
    public void User_work_goes_into_the_work_hours_across_days()
    {
        var forecast = Run(Input(Pbi(1, Stage("review", userHours: 10))));

        Assert.Equal([(Utc(27, 9), Utc(27, 17)), (Utc(30, 9), Utc(30, 11))], TimesOf(forecast, 1, SlotKinds.User));
    }

    [Fact]
    public void A_short_part_takes_half_an_hour_and_no_chunk_is_shorter()
    {
        var forecast = Run(Input(Pbi(1, Stage("review", userHours: 0.25m))), Utc(27, 16, 45));

        Assert.Equal([(Utc(30, 9), Utc(30, 9, 30))], TimesOf(forecast, 1, SlotKinds.User));
    }

    [Fact]
    public void A_rest_under_half_an_hour_becomes_a_half_hour_chunk()
    {
        var forecast = Run(Input(Pbi(1, Stage("review", userHours: 1.25m))), Utc(27, 16));

        Assert.Equal([(Utc(27, 16), Utc(27, 17)), (Utc(30, 9), Utc(30, 9, 30))], TimesOf(forecast, 1, SlotKinds.User));
    }

    [Fact]
    public void Work_hours_keep_their_local_time_over_a_clock_change()
    {
        var kyiv = new WorkHoursSettings { TimeZone = "Europe/Kyiv" };
        var input = Input(Pbi(1, Stage("review", userHours: 16))) with { WorkHours = kyiv };

        var forecast = Run(input, new DateTime(2027, 3, 26, 0, 0, 0, DateTimeKind.Utc));

        Assert.Equal(
            [(March(26, 7), March(26, 15)), (March(29, 6), March(29, 14))],
            TimesOf(forecast, 1, SlotKinds.User));
    }

    [Fact]
    public void The_hour_the_clock_skips_is_not_working_time()
    {
        var nights = new WorkHoursSettings { TimeZone = "Europe/Kyiv", Days = [7], Start = "02:00", End = "05:00" };
        var input = Input(Pbi(1, Stage("review", userHours: 3))) with { WorkHours = nights };

        var forecast = Run(input, new DateTime(2027, 3, 27, 12, 0, 0, DateTimeKind.Utc));

        // 02:00 (UTC+2) to 05:00 (UTC+3) on 28 March lasts two hours; the third waits a week.
        Assert.Equal(
            [(March(28, 0), March(28, 2)), (new DateTime(2027, 4, 3, 23, 0, 0, DateTimeKind.Utc), new DateTime(2027, 4, 4, 0, 0, 0, DateTimeKind.Utc))],
            TimesOf(forecast, 1, SlotKinds.User));
    }

    [Fact]
    public void A_locked_slot_stays_blocks_its_time_and_counts_toward_its_part()
    {
        var locked = Lock(2, "review", SlotKinds.User, Utc(27, 9), Utc(27, 11));
        var input = Input(Pbi(1, Stage("review", userHours: 1)), Pbi(2, Stage("review", userHours: 3))) with { Locks = [locked] };

        var forecast = Run(input);

        Assert.Equal([(Utc(27, 11), Utc(27, 12))], TimesOf(forecast, 1, SlotKinds.User));
        Assert.Equal([(Utc(27, 9), Utc(27, 11)), (Utc(27, 12), Utc(27, 13))], TimesOf(forecast, 2, SlotKinds.User));
        Assert.Equal([true, false], forecast.Slots.Where(slot => slot.PbiId == 2).Select(slot => slot.Locked));
    }

    [Fact]
    public void A_locked_agent_slot_blocks_a_lane()
    {
        var locked = Lock(2, "implement", SlotKinds.Agent, Utc(27, 9), Utc(27, 11));
        var input = Input(Pbi(1, Stage("implement", agentHours: 2)), Pbi(2, Stage("implement", agentHours: 2))) with { Locks = [locked] };

        var forecast = Run(input);

        Assert.Equal([(Utc(27, 11), Utc(27, 13))], TimesOf(forecast, 1, SlotKinds.Agent));
        Assert.Equal([(Utc(27, 9), Utc(27, 11))], TimesOf(forecast, 2, SlotKinds.Agent));
    }

    [Fact]
    public void Finished_stages_are_not_planned_and_design_means_planning()
    {
        var item = Pbi(1, Stage("planning", agentHours: 1), Stage("refinement", agentHours: 1), Stage("implement", agentHours: 1))
            with { FinishedKinds = ["design", "refinement"] };

        var forecast = Run(Input(item, Pbi(2, Stage("test", agentHours: 1)) with { FinishedKinds = ["test"] }));

        Assert.Equal([(1, "implement")], forecast.Slots.Select(slot => (slot.PbiId!.Value, slot.Stage)));
        Assert.Single(forecast.Items);
    }

    [Fact]
    public void Calibrated_stages_and_user_time_take_their_ratios_and_a_delay_carries_into_the_bound()
    {
        var ratios = new CalibrationRatios(
            [new StageRatio("implement", 2, 3, true), new StageRatio("test", 5, 6, false)],
            new CalibrationRatio(0.5, 2, true));
        var input = Input(Pbi(1, Stage("implement", agentHours: 1, userHours: 2)), Pbi(2, Stage("test", agentHours: 1))) with { Ratios = ratios };

        var forecast = Run(input);

        Assert.Equal([(Utc(27, 8), Utc(27, 10))], TimesOf(forecast, 1, SlotKinds.Agent));
        Assert.Equal([(Utc(27, 10), Utc(27, 11))], TimesOf(forecast, 1, SlotKinds.User));
        Assert.Equal(
            [new ItemDates(2, null, Utc(27, 10), Utc(27, 11), Utc(27, 11), Utc(27, 12, 30), false), new ItemDates(1, null, Utc(27, 8), Utc(27, 11), Utc(27, 8), Utc(27, 15), false)],
            forecast.Items.OrderByDescending(item => item.PbiId));
    }

    [Fact]
    public void Without_calibration_the_bound_is_half_as_long_again()
    {
        var forecast = Run(Input(Pbi(1, Stage("implement", agentHours: 2, userHours: 2))));
        var dates = Assert.Single(forecast.Items);

        Assert.Equal((Utc(27, 12), Utc(27, 14)), (dates.Result, dates.BoundResult));
    }

    [Fact]
    public void The_implementation_starts_with_the_implement_stage_else_with_the_first_stage_left()
    {
        var withImplement = Pbi(1, Stage("planning", agentHours: 1), Stage("implement", agentHours: 1));
        var without = Pbi(2, Stage("review", agentHours: 1), Stage("test", agentHours: 1));

        var forecast = Run(Input(withImplement, without) with { Lanes = 2 });

        Assert.Equal(Utc(27, 9), forecast.Items.Single(item => item.PbiId == 1).ImplementationStart);
        Assert.Equal(Utc(27, 8), forecast.Items.Single(item => item.PbiId == 2).ImplementationStart);
    }

    [Theory]
    [InlineData("UTC", 27, false)]
    [InlineData("UTC", 26, true)]
    [InlineData("Pacific/Auckland", 27, true)]
    public void An_item_is_late_when_its_result_day_is_after_the_sprints_finish(string timeZone, int finishDay, bool late)
    {
        // Ends 27 November 12:00 UTC, which is 28 November in Auckland.
        var input = Input(Pbi(1, Stage("implement", agentHours: 4)) with { InCurrentSprint = true }) with
        {
            SprintFinish = new DateOnly(2026, 11, finishDay),
            WorkHours = new WorkHoursSettings { TimeZone = timeZone },
        };

        var forecast = Run(input);

        Assert.Equal(late, Assert.Single(forecast.Items).Late);
    }

    [Fact]
    public void Only_a_pbi_of_the_current_sprint_is_late()
    {
        var work = Stage("implement", agentHours: 1);
        var task = Pbi(0, work) with { Key = new ItemKey(null, "AT-1") };
        var input = Input(Pbi(1, work) with { InCurrentSprint = true }, Pbi(2, work), task) with { SprintFinish = new DateOnly(2026, 11, 26) };

        var forecast = Run(input);

        Assert.Equal([1], forecast.Items.Where(item => item.Late).Select(item => item.PbiId!.Value));
        Assert.Equal(3, forecast.Items.Count);
    }

    [Fact]
    public void A_user_part_without_hours_places_nothing()
    {
        var forecast = Run(Input(Pbi(1, Stage("implement", agentHours: 1, userHours: 0))));

        Assert.Equal(SlotKinds.Agent, Assert.Single(forecast.Slots).Kind);
    }

    [Fact]
    public void The_same_input_at_the_same_minute_gives_the_same_slots_in_any_item_order()
    {
        var items = Enumerable.Range(1, 5).Select(id => Pbi(id, Stage("implement", agentHours: 3, userHours: 4)) with { CreatedAt = Utc(1, 0) }).ToArray();

        var forecast = Run(Input(items) with { Lanes = 2 }, Utc(27, 8).AddSeconds(1));
        var again = Run(Input([.. items.Reverse()]) with { Lanes = 2 }, Utc(27, 8).AddSeconds(59));

        Assert.Equal(forecast.Slots, again.Slots);
        Assert.Equal(forecast.Items, again.Items);
        Assert.Equal(Utc(27, 8, 1), forecast.Slots[0].StartsAt);
    }

    [Fact]
    public void A_work_day_shorter_than_a_chunk_is_refused()
    {
        var input = Input(Pbi(1, Stage("review", userHours: 1))) with { WorkHours = new WorkHoursSettings { Start = "09:00", End = "09:20" } };

        var forecast = ScheduleForecaster.Forecast(input, FridayMorning);

        Assert.False(forecast.Ok);
        Assert.StartsWith("The work day is shorter", forecast.Problem!.Detail);
    }

    [Fact]
    public void Work_beyond_the_planning_horizon_is_refused()
    {
        var forecast = ScheduleForecaster.Forecast(Input(Pbi(1, Stage("review", userHours: 1_000_000))), FridayMorning);

        Assert.False(forecast.Ok);
    }

    [Fact]
    public void A_lock_beyond_the_planning_horizon_is_refused_not_thrown()
    {
        var locked = Lock(1, "planning", SlotKinds.Agent, new DateTime(2050, 1, 1, 0, 0, 0, DateTimeKind.Utc), new DateTime(2050, 1, 1, 1, 0, 0, DateTimeKind.Utc));
        var input = Input(Pbi(1, Stage("planning", agentHours: 1), Stage("review", userHours: 1))) with { Locks = [locked] };

        var forecast = ScheduleForecaster.Forecast(input, FridayMorning);

        Assert.False(forecast.Ok);
    }

    [Fact]
    public void A_requested_lock_replaces_the_saved_locks_of_its_part_and_past_locks_are_dropped()
    {
        var item = Pbi(1, Stage("review", agentHours: 1, userHours: 4));
        PlannedSlot[] saved =
        [
            Saved(1, SlotKinds.User, Utc(30, 9), Utc(30, 10), locked: true),
            Saved(1, SlotKinds.Agent, Utc(26, 9), Utc(26, 10), locked: true),
            Saved(1, SlotKinds.Agent, Utc(30, 12), Utc(30, 13), locked: false),
        ];
        var requested = new SlotLock(1, null, "review", SlotKinds.User, new DateTimeOffset(Utc(30, 14)).AddSeconds(30), new DateTimeOffset(Utc(30, 15)));

        var locks = ForecastLocks.Effective(saved, [requested], [item], FridayMorning);

        Assert.Equal([Lock(1, "review", SlotKinds.User, Utc(30, 14), Utc(30, 15))], locks.Value!);
    }

    [Fact]
    public void Locking_a_finished_stage_is_refused_and_its_saved_lock_is_dropped()
    {
        var item = Pbi(1, Stage("review", userHours: 1)) with { FinishedKinds = ["review"] };
        PlannedSlot[] saved = [Saved(1, SlotKinds.User, Utc(30, 9), Utc(30, 10), locked: true)];
        var requested = new SlotLock(1, null, "review", SlotKinds.User, new DateTimeOffset(Utc(30, 9)), new DateTimeOffset(Utc(30, 10)));

        var kept = ForecastLocks.Effective(saved, [], [item], FridayMorning);
        var refused = ForecastLocks.Effective(saved, [requested], [item], FridayMorning);

        Assert.Empty(kept.Value!);
        Assert.StartsWith("Nothing to lock", refused.Problem!.Detail);
    }

    private static DateTime March(int day, int hour) => new(2027, 3, day, hour, 0, 0, DateTimeKind.Utc);

    private static PlannedSlot Saved(int pbi, string kind, DateTime startsAt, DateTime endsAt, bool locked) => new(pbi, null, "review", kind, startsAt, endsAt, startsAt, endsAt, locked);
}
