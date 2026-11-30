import { LocalText } from "@powerloom/ui";
import Link from "next/link";
import type { Attention } from "@/lib/systemStatus";
import { dismissReplacedEditsForm } from "./replacedEditsActions";

const REPLACED_EDITS = "replaced-edits";

// What PowerLoom asks the user to look at; the dead-letter entry links to the list below, and an item with links names the
// pages that show it.
export function AttentionList({ items }: { items: Attention[] }) {
  return (
    <ul className="attention-list">
      {items.map((item, index) => (
        <li key={index} className={item.severity === "failed" ? "text-error" : "text-warn"}>
          <AttentionText item={item} />
          <AttentionLinks item={item} />
          <DismissReplacedEdits item={item} />
        </li>
      ))}
    </ul>
  );
}

function AttentionText({ item }: { item: Attention }) {
  return item.component === "messaging" ? <Link href="/dashboard?tab=application#dead-letters"><LocalText text={item.message} /></Link> : <LocalText text={item.message} />;
}

function AttentionLinks({ item }: { item: Attention }) {
  if (!item.links?.length) {
    return null;
  }

  return (
    <span className="attention-links">
      {" "}Old versions: {item.links.map((link, index) => <span key={link.href}>{index > 0 ? ", " : ""}<Link href={link.href}>{link.label}</Link></span>)}.
    </span>
  );
}

function DismissReplacedEdits({ item }: { item: Attention }) {
  if (item.component !== REPLACED_EDITS) {
    return null;
  }

  return (
    <form action={dismissReplacedEditsForm} className="attention-dismiss">
      <button type="submit" className="secondary">Got it</button>
    </form>
  );
}
