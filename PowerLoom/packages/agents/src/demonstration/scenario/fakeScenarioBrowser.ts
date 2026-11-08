import type { ToolDefinition } from "@agenttools/runtime";
import type { Raster } from "../media/models/Raster";
import type { FrameCamera } from "./models/FrameCamera";

type Call = { name: string; input: Record<string, any> };
type Options = { failing?: string; missing?: string; password?: string; masks?: number; hidden?: number; endPath?: string; missingText?: string[]; slowSignIn?: number; unverifiedSignIn?: number; slowClick?: string; loadingPolls?: number; slowWaitFor?: { text: string; times: number }; unlinkedLabel?: boolean; dateField?: string; frame?: (shot: number) => Raster };

const NAMES = ["browser_open", "browser_close", "browser_navigate", "browser_resize", "browser_emulate_media", "browser_evaluate", "browser_click", "browser_type", "browser_type_secret", "browser_press_key", "browser_select_option", "browser_wait_for"];
const UNVERIFIED = { text: "### Error\nCurrent page is outside the guide's allowed origins or could not be verified. Navigate to an allowed URL.", isError: true };
const TIMED_OUT = { text: "### Error\nTimeoutError: browserBackend.callTool: Timeout 5000ms exceeded.", isError: true };

// Tests only: a browser that answers like the Playwright MCP tools (a box for a known selector, an error for the one
// configured missing) and a camera that returns numbered solid frames; every call is recorded.
export function fakeScenarioBrowser(options: Options = {}) {
  const calls: Call[] = [];
  let slowWaits = options.slowSignIn ?? 0;
  let slowTextWaits = options.slowWaitFor?.times ?? 0;
  let unverifiedWaits = options.unverifiedSignIn ?? 0;
  let loadingPolls = options.loadingPolls ?? 0;
  const tools: ToolDefinition<any>[] = NAMES.map((name) => ({
    name, description: "", input: {},
    handler: async (input: Record<string, any>) => {
      calls.push({ name, input });

      if (name === options.failing) {
        return { text: "### Error\nError: DevHub isn't running", isError: true };
      }

      if (name === "browser_type_secret" && input.submit && options.slowSignIn !== undefined) {
        return TIMED_OUT;
      }

      if (name === "browser_wait_for" && input.text === "Signed in as" && unverifiedWaits > 0) {
        unverifiedWaits--;

        return UNVERIFIED;
      }

      if (name === "browser_click" && input.target === options.slowClick) {
        return TIMED_OUT;
      }

      if (name === "browser_evaluate" && String(input.function).includes("readyState")) {
        return { text: `### Result\n{ "state": "${loadingPolls-- > 0 ? "loading" : "complete"}" }` };
      }

      if (name === "browser_wait_for" && input.text === options.slowWaitFor?.text && slowTextWaits > 0) {
        slowTextWaits--;

        return TIMED_OUT;
      }

      if (name === "browser_wait_for" && input.text && slowWaits > 0) {
        slowWaits--;

        return TIMED_OUT;
      }

      return name === "browser_evaluate" ? evaluate(input, options) : { text: "done" };
    },
  }));
  let shots = 0;
  const frame = options.frame ?? ((shot: number) => solid(64, 40, shot));
  const camera: FrameCamera = { captureFrame: async () => ({ raster: frame(++shots), masks: options.masks ?? 0, hidden: options.hidden ?? 0, sha256: String(shots).padStart(64, "0") }) };

  return { tools, camera, calls };
}

export function solid(width: number, height: number, value: number): Raster {
  return { width, height, data: Buffer.alloc(width * height * 4, value) };
}

function evaluate(input: Record<string, any>, options: Options) {
  const script = String(input.function);

  if (script.includes("data-powerloom-field")) {
    return { text: `### Result\n${options.unlinkedLabel ? "{ \"tagged\": true }" : "{ \"problem\": \"0 usable fields follow a label\" }"}` };
  }

  if (script.includes("scrollIntoView")) {
    return input.target === options.missing
      ? { text: "### Error\nError: strict mode violation: no element", isError: true }
      : { text: `### Result\n{ "x": 100, "y": 50, "width": 80, "height": 20, "visible": true, "secret": ${input.target === options.password}, "typesWhole": ${input.target === options.dateField} }` };
  }

  if (script.includes("missing:")) {
    return { text: `### Result\n${JSON.stringify({ path: options.endPath ?? "/settings", missing: options.missingText ?? [] })}` };
  }

  return { text: "### Result\n{ \"ok\": true }" };
}
