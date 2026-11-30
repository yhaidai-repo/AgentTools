import { CronText, ScheduleWords } from "@powerloom/ui";

// An agent's cron in words: read in the agent's time zone when it has one (the vault review's 21:15 is the user's time), else the cron's
// UTC time on the viewer's clock.
export function AgentScheduleText({ cron, timeZone }: { cron: string; timeZone: string | null }) {
  return timeZone ? <ScheduleWords cron={cron} timeZone={timeZone} /> : <CronText cron={cron} />;
}
