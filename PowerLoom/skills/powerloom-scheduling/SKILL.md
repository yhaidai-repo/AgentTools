---
name: powerloom-scheduling
description: "How a PowerLoom agent plans the work schedule with workSchedule_forecast and workSchedule_save: when to forecast, reading the differences, saving or proposing, and what to tell the user. Use after recording an estimate, or when asked when work gets done. Only for agents with the workSchedule tools."
metadata:
  audience: powerloom
  category: planning
---

# Work schedule

PowerLoom plans, from the latest estimates, when each open PBI and task of the vault gets done: agents work in the vault's parallel runs, the user in their work hours. Nothing re-plans on its own: a run that changes an estimate does.

## When to forecast
- After `record_estimate` (when your tools include it), or when the latest estimate still holds and no saved schedule has your item.
- In a coordinating run: after your workers recorded or changed estimates, even though you recorded none yourself.
- Last: once your main output is saved and handed on, before `write_result`.
- Once per run. Forecast again only after another estimate was recorded.
- Calling `workSchedule_forecast` or `workSchedule_save` stores the estimate you recorded so far. Record it in full first.

## Reading the forecast
- Times are UTC. `result` is the typical date, `boundResult` the date 80% of such work stays within.
- `slotsAdded` and `slotsRemoved` both 0: the saved schedule is already this one. Save nothing, ask nothing.
- `changedItems`: `saved` null means newly planned; `forecast` null means no longer planned; otherwise compare the two.
- Pushed later: the day of `forecast.result` is after the day of `saved.result`.
- Sprint at risk: `late` is true (the result is after the current sprint's finish). Newly late matters most.
- Slots start now, so times move by minutes or hours between two forecasts. A difference that moves no item to another day, adds or drops no item and changes no `late` is not news.
- An item missing from `items` has no estimate with stages, or no stage left. If it is yours, say so.
- `locks`: only for slots the user asked you to fix. Never invent one.

## Saving: the forecast's `approval` decides
- Nothing is news: call nothing more; say the saved schedule still holds.
- `auto`: `workSchedule_save` saves at once.
- `ask`: `workSchedule_save` saves nothing. PowerLoom gives the user one task with Apply and Reject (`proposal` in the answer) and saves when they apply it. A newer proposal replaces an open one.
- Then carry on and finish the run. Don't wait, don't ask with `hand_off`, don't list it in `waiting_for`; the answer doesn't run your task again.
- A refused save or forecast: report it in your result; the rest of your work stands.

## What to tell the user (in `write_result`)
- Your item: planned implementation start and result, with the 80% date.
- Items pushed later, by title, with the old and new day.
- Items at risk of missing the sprint.
- Whether the schedule was saved, waits for the user in the proposal (name its id), or stays as it was.
- Plain words and titles, dates without times unless the same day matters; no slot lists.
