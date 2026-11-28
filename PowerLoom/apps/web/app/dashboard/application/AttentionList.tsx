import { LocalText } from "@powerloom/ui";
import Link from "next/link";
import type { Attention } from "@/lib/systemStatus";

// What PowerLoom asks the user to look at; the dead-letter entry links to the list below.
export function AttentionList({ items }: { items: Attention[] }) {
  return (
    <ul className="attention-list">
      {items.map((item, index) => (
        <li key={index} className={item.severity === "failed" ? "text-error" : "text-warn"}>
          {item.component === "messaging" ? <Link href="/dashboard?tab=application#dead-letters"><LocalText text={item.message} /></Link> : <LocalText text={item.message} />}
        </li>
      ))}
    </ul>
  );
}
