import type { ReplyStatus } from "@/models/ReplyStatus";
import { runTone } from "./stepLooks";

const LABELS: Record<string, string> = {
  running: "Running",
  open: "Waiting",
  failed: "Failed",
};

export function replyStatus(outcome: string): ReplyStatus {
  const tone = runTone(outcome);

  return { tone, label: LABELS[tone] ?? "Answered" };
}
