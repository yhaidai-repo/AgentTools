import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { markdownComponents } from "../lib/markdownComponents";

// One agent-written line (a list item: a finding, a risk, an option) as inline markdown: **bold**, `code` and links show
// formatted, in the line they were written on. Raw HTML in it is shown as text, never run. Absolute links open a new tab.
export function MarkdownInline({ text }: { text?: string | null }) {
  const markdown = text ?? "";

  return <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents(markdown, { p: Unwrapped })}>{markdown}</ReactMarkdown>;
}

function Unwrapped({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}
