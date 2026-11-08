import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { MarkdownLink } from "./MarkdownLink";

// One agent-written line (a list item: a finding, a risk, an option) as inline markdown: **bold**, `code` and links show
// formatted, in the line they were written on. Raw HTML in it is shown as text, never run. Absolute links open a new tab.
export function MarkdownInline({ text }: { text: string }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: MarkdownLink, p: Unwrapped }}>{text}</ReactMarkdown>;
}

function Unwrapped({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}
