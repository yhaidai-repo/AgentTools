import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// One agent-written line (a list item: a finding, a risk, an option) as inline markdown: **bold**, `code` and links show
// formatted, in the line they were written on. Raw HTML in it is shown as text, never run. Links open a new tab.
export function MarkdownInline({ text }: { text: string }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: NewTabLink, p: Unwrapped }}>{text}</ReactMarkdown>;
}

function Unwrapped({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}

function NewTabLink({ href, children }: { href?: string; children?: React.ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}
