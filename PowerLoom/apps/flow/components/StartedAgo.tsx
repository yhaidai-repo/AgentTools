import { TimeAgo } from "@powerloom/ui";
import { ClockIcon } from "./ClockIcon";

// When an execution started: the clock and how long ago (the exact time on hover).
export function StartedAgo({ date }: { date: string }) {
  return <><ClockIcon /> <TimeAgo date={date} /></>;
}
