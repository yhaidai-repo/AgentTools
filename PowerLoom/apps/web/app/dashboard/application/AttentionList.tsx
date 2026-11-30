import { LocalText } from "@powerloom/ui";
import Link from "next/link";
import type { Attention } from "@/lib/systemStatus";
import { deadLetterPointer } from "./deadLetterPointer";
import { dismissReplacedEditsForm } from "./replacedEditsActions";

const REPLACED_EDITS = "replaced-edits";

// What PowerLoom asks the user to look at; the dead-letter entry links to the list below, and an item with links names the
// pages that show it.
export function AttentionList({ items, deadLetters }: { items: Attention[]; deadLetters: number }) {
  return (
    <ul className="attention-list">
      {items.map((item, index) => (
        <li key={index} className={item.severity === "failed" ? "text-error" : "text-warn"}>
          <AttentionText item={item} deadLetters={deadLetters} />
          <AttentionLinks item={item} />
          <DismissReplacedEdits item={item} />
        </li>
      ))}
    </ul>
  );
}

function AttentionText({ item, deadLetters }: { item: Attention; deadLetters: number }) {
  return item.component === "messaging" ? <a href="#dead-letters">{deadLetterPointer(deadLetters)}</a> : <LocalText text={item.message} />;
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
