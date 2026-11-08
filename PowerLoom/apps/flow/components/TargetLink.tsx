import Link from "next/link";
import { ExternalLink } from "@powerloom/ui";
import type { TargetView } from "@/lib/views";

// What an execution runs for: a task opens in Flow; a PBI opens in the web app, in a new tab (↗).
export function TargetLink({ target }: { target: TargetView }) {
  if (target.external) {
    return <ExternalLink href={target.url}>{target.label} ↗</ExternalLink>;
  }

  return <Link href={target.url}>{target.label}</Link>;
}
