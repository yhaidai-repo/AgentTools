import type { ToolDefinition } from "@agenttools/runtime";
import type { BrowserClient } from "@powerloom/browser";
import { guideUrlAllowed, readGuideRequest } from "@powerloom/core";
import { GuideCapture } from "./capture/GuideCapture";

// Task-scoped UI boundary. DevHub remains a browser host in remote mode, without local stack control. The capture
// boundary (masked screenshots, renderer frames) sits inside it: the policy checks the page before a capture runs, and
// the scenario renderer drives these same policy-bound tools.
export function demonstrationTools(tools: ToolDefinition<any>[], body: string, capture = new GuideCapture(), owner = "", client: BrowserClient | null = null): ToolDefinition<any>[] {
  let request;
  try { request = readGuideRequest(body); } catch { return []; }
  capture.bind(owner, client, request.maskSelectors);
  const origins = request.allowedOrigins;
  // The last page a check saw on an allowed origin: a file chooser or dialog it opened hides the page URL from the snapshot (FR-60).
  let verifiedUrl: string | null = null;
  // A check that sees a page URL replaces what was verified (null when that page is off-origin); a modal shows none and keeps it.
  const noteVerified = (text: string) => {
    if (/Page URL:/.test(text)) verifiedUrl = allowedUrlOf(text, origins);
  };
  const snapshot = tools.find(tool => tool.name === "browser_snapshot");
  // The single-service tools would start or repoint services outside the requested ones: a guide never gets them.
  const scoped = tools.filter(tool => tool.name !== "http_request" && !SERVICE_TOOLS.includes(tool.name)).filter(tool => request.mode !== "remote-url" || !["list_services", "start_stack", "stack_status", "stack_logs", "stop_stack"].includes(tool.name));
  const bounded = capture.wrap(scoped).map(tool => ({
    ...tool,
    handler: async (input: any) => {
      if (tool.name === "start_stack" && (input.branch !== request.branch || input.services.some((s: string) => !request.services.includes(s)))) return denied("Start only the requested branch and services.");
      if ((tool.name === "browser_navigate" || tool.name === "http_request" || tool.name === "browser_tabs") && input.url && !guideUrlAllowed(input.url, origins)) return denied("URL is outside the guide's allowed origins.");
      if (tool.name.startsWith("browser_") && !["browser_open", "browser_close", "browser_navigate", "browser_snapshot", "browser_tabs"].includes(tool.name)) {
        if (!snapshot) return denied("Browser snapshot unavailable.");
        const current = await snapshot.handler({});
        const onModal = modalOnVerifiedPage(current.text, verifiedUrl, origins);
        noteVerified(current.text);
        if (!pageAllowed(current.text, origins) && !onModal) return denied("Current page is outside the guide's allowed origins or could not be verified. Navigate to an allowed URL.");
        if (onModal && !MODAL_TOOLS.includes(tool.name)) return denied("A file chooser or dialog is open: answer it with browser_file_upload or browser_handle_dialog first.");
      }
      const result = await tool.handler(tool.name === "start_stack" ? { ...input, strictBranch: true } : input);
      if (FORGETS_PAGE.includes(tool.name) || (tool.name === "browser_navigate" && result.isError)) verifiedUrl = null;
      else if (tool.name.startsWith("browser_") && !result.isError) noteVerified(result.text);
      if (["browser_navigate", "browser_snapshot"].includes(tool.name) && !result.isError && !pageAllowed(result.text, origins)) {
        if (/Page URL:\s*about:blank(?:\s|$)/.test(result.text)) return denied(`The browser case is still blank. Use browser_navigate with the task's allowed URL ${request.url} before taking a snapshot. No new sign-in origin is needed for a blank page.`);
        return denied("Navigation reached an unapproved or unverifiable page. Add the required sign-in origin to task inputs before continuing.");
      }
      return result;
    },
  }));
  capture.attach(bounded);
  return bounded;
}
const SERVICE_TOOLS = ["start_service", "stop_service", "restart_service", "switch_dependency"];
const MODAL_TOOLS = ["browser_file_upload", "browser_handle_dialog"];
// Tools after which the page in front is unknown until a check sees it again.
const FORGETS_PAGE = ["browser_tabs", "browser_close", "browser_open"];

function pageAllowed(text: string, origins: string[]): boolean {
  return allowedUrlOf(text, origins) !== null;
}

function allowedUrlOf(text: string, origins: string[]): string | null {
  const url = /Page URL:\s*(\S+)/.exec(text)?.[1];

  return url !== undefined && guideUrlAllowed(url, origins) ? url : null;
}

// While a file chooser or dialog is open the browser answers a snapshot with its modal state and no page URL: the modal belongs
// to the page the last check verified, so its tool (browser_file_upload, browser_handle_dialog) may act. A page showing its URL
// is judged by that URL, so an off-origin page is still refused.
function modalOnVerifiedPage(text: string, verifiedUrl: string | null, origins: string[]): boolean {
  const showsNoPage = /Page URL:/.exec(text) === null;

  return showsNoPage && /###\s*Modal state/.test(text) && verifiedUrl !== null && guideUrlAllowed(verifiedUrl, origins);
}
function denied(text: string) { return { text, isError: true }; }
