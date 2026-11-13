import Link from "next/link";
import type { TargetView } from "@/lib/views";

// What an execution runs for: a task or a PBI, each opens on its page in Flow.
export function TargetLink({ target }: { target: TargetView }) {
  return <Link href={target.url}>{target.label}</Link>;
}
