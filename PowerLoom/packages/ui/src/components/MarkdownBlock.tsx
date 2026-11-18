"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { markdownComponents } from "../lib/markdownComponents";

// Markdown as a page, with its source one click away (user decision 2026-10-02: synced PBIs and agents' texts are
// markdown). Raw HTML in it is shown as text, never run: the content comes from ADO and agents. Absolute links open a new tab.
export function MarkdownBlock({ text, imageUrls }: { text: string; imageUrls?: Record<string, string> }) {
  const [showSource, setShowSource] = useState(false);

  return (
    <div className="markdown-block">
      <button type="button" className="link-button" onClick={() => setShowSource(!showSource)}>{showSource ? "Show formatted" : "Show markdown"}</button>
      {showSource ? <div className="text-block">{text}</div> : <div className="text-block markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents(text, imageUrls ? { img: ({ src, alt }: { src?: string | Blob; alt?: string }) => typeof src === "string" && imageUrls[src] ? <img src={imageUrls[src]} alt={alt ?? ""} /> : <span>Image unavailable</span> } : {})}>{text}</ReactMarkdown></div>}
    </div>
  );
}
