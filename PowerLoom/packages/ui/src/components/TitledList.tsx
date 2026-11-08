import { MarkdownInline } from "./MarkdownInline";

// A heading and its bullet list (each item agent-written markdown, shown formatted); nothing at all when the list is empty.
export function TitledList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <>
      <h3>{title}</h3>
      <ul>{items.map((item, index) => <li key={index}><MarkdownInline text={item} /></li>)}</ul>
    </>
  );
}
