import { CronText, ScheduleWords } from "@powerloom/ui";

// An agent's cron in words: read on the wall clock of the agent's time zone when it has one (the vault review's 21:15 is the user's time),
// else the cron's UTC time on the viewer's clock.
export function AgentScheduleText({ cron, timeZone }: { cron: string; timeZone: string | null }) {
  return timeZone ? <ScheduleWords cron={cron} /> : <CronText cron={cron} />;
}
