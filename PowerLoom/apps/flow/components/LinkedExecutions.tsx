import Link from "next/link";
import { splitExecutionRefs } from "@/lib/executionRefs";
import { executionUrl } from "@/lib/webUrl";

// A line of text with the executions it names (FX-12) linked to their pages: provenance ("Start over of FX-1") and the
// refusals that name another execution ("FX-1 was started over as FX-2").
export function LinkedExecutions({ text }: { text: string }) {
  return (
    <>
      {splitExecutionRefs(text).map((segment, index) => segment.executionId === null ? segment.text : <Link key={index} href={executionUrl(segment.executionId)}>{segment.text}</Link>)}
    </>
  );
}
