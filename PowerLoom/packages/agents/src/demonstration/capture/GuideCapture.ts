import { createHash } from "node:crypto";
import type { ToolDefinition, ToolResult } from "@agenttools/runtime";
import type { BrowserClient } from "@powerloom/browser";
import { DEFAULT_GLOBAL_SENSITIVE_TYPES, type SensitiveType } from "@powerloom/core";
import type { CaptureRecord } from "../models/CaptureRecord";
import type { Raster } from "../media/models/Raster";
import { encodePng, tryDecodePng } from "../media/raster";
import { applyRegion, applySolidBlur } from "../media/regions";
import type { FrameCamera } from "../scenario/models/FrameCamera";
import { ALWAYS_MASKED, evaluatedObject, maskBoxes, maskBoxesScript } from "./pageScripts";
import { loadNameLists, NAME_RUNS_SCRIPT, namesIn } from "./nameDetection";
import type { VaultRulesResult } from "./models/VaultRulesResult";
import { NO_VAULT_RULES } from "./sensitiveRules";
import { sensitiveBoxesScript } from "./sensitiveScript";

const SIMPLE_FILE = /^[A-Za-z0-9][A-Za-z0-9_-]*\.png$/;

type Captured = { record: CaptureRecord; raster: Raster; page: string | null } | { problem: string };

// The run's screenshot boundary (Demonstration): every screenshot is masked and its sensitive values are hidden before
// the agent sees it, the raw file stays in the browser service, and what was hidden is remembered for the derivatives. The scenario renderer takes its
// frames through the same boundary, with the run's browser tools behind the task's policy.
export class GuideCapture implements FrameCamera {
  private owner: string | null = null;
  private client: BrowserClient | null = null;
  private selectors: string[] = ALWAYS_MASKED;
  private types: SensitiveType[] = [...DEFAULT_GLOBAL_SENSITIVE_TYPES];
  private vaultRules: VaultRulesResult = { rules: NO_VAULT_RULES };
  private openCase: string | null = null;
  private screenshotTool: ToolDefinition<any> | null = null;
  private evaluateTool: ToolDefinition<any> | null = null;
  private policyTools: ToolDefinition<any>[] = [];
  private readonly records = new Map<string, CaptureRecord>();
  private shotNumber = 0;

  bind(owner: string, client: BrowserClient | null, maskSelectors: string[]): void {
    this.owner = owner;
    this.client = client;
    this.selectors = [...ALWAYS_MASKED, ...maskSelectors];
  }

  useSensitiveTypes(types: SensitiveType[]): void {
    this.types = types;
  }

  /** The vault's own rules for its sensitive types; when they couldn't be read, every capture is refused with the reason. */
  useVaultRules(rules: VaultRulesResult): void {
    this.vaultRules = rules;
  }

  get sensitiveTypes(): SensitiveType[] {
    return this.types;
  }

  get runOwner(): string | null {
    return this.owner;
  }

  /** The browser tools with screenshots masked and the open case tracked. */
  wrap(tools: ToolDefinition<any>[]): ToolDefinition<any>[] {
    this.screenshotTool = tools.find((tool) => tool.name === "browser_take_screenshot") ?? null;
    this.evaluateTool = tools.find((tool) => tool.name === "browser_evaluate") ?? null;

    return tools.map((tool) => ({ ...tool, handler: this.handlerFor(tool) }));
  }

  /** The run's browser tools as the agent gets them (this boundary, then the task's origin policy): what the renderer drives. */
  attach(tools: ToolDefinition<any>[]): void {
    this.policyTools = tools;
  }

  get browserTools(): ToolDefinition<any>[] {
    return this.policyTools;
  }

  record(caseName: string, file: string): CaptureRecord | null {
    return this.records.get(caseName + "/" + file) ?? null;
  }

  /** The screenshot again, masked exactly as the agent saw it; refused when the file changed since it was taken. */
  async readMasked(caseName: string, file: string): Promise<{ record: CaptureRecord; raster: Raster } | { problem: string }> {
    const record = this.record(caseName, file);

    if (!record || !this.owner || !this.client) {
      return { problem: "Only screenshots this run took with browser_take_screenshot can be imported." };
    }

    const answer = await this.client.browserImage(this.owner, caseName, file);

    if (!answer.ok) {
      return { problem: answer.message };
    }

    const bytes = Buffer.from(answer.value.base64, "base64");

    const raster = sha256(bytes) === record.rawSha256 ? await tryDecodePng(bytes) : null;

    if (!raster) {
      return { problem: `${file} changed since it was captured; take the screenshot again.` };
    }

    this.hideIn(raster, record);

    return { record, raster };
  }

  /** A renderer frame: the open case's viewport, masked like any screenshot; how many regions needed a mask and how many
   *  sensitive values were hidden. A render's
   *  case is new, with no saved password to autofill, so an empty password field has nothing to show and needs no mask. */
  async captureFrame(file: string): Promise<{ raster: Raster; masks: number; hidden: number; sha256: string } | { problem: string }> {
    const captured = await this.capture(file, false, true);

    if ("problem" in captured) {
      return captured;
    }

    return { raster: captured.raster, masks: captured.record.masks.length, hidden: captured.record.hidden.length, sha256: captured.record.rawSha256 };
  }

  private handlerFor(tool: ToolDefinition<any>): (input: any) => Promise<ToolResult> {
    if (tool.name === "browser_take_screenshot") {
      return (input) => this.screenshot(input);
    }

    if (tool.name === "browser_open" || tool.name === "browser_close") {
      return (input) => this.trackCase(tool, input);
    }

    return tool.handler;
  }

  private async screenshot(input: Record<string, unknown>): Promise<ToolResult> {
    if (input.target || input.element) {
      return failure("Capture the viewport or the full page; crop it later in add_guide_image.");
    }

    if (input.filename !== undefined && !SIMPLE_FILE.test(String(input.filename))) {
      return failure("Use a simple .png filename such as 03-rule-form.png.");
    }

    const file = input.filename ? String(input.filename) : `shot-${++this.shotNumber}.png`;
    const captured = await this.capture(file, input.fullPage === true);

    if ("problem" in captured) {
      return failure(captured.problem);
    }

    const masked = captured.record.masks.length;
    const hidden = captured.record.hidden.length;

    return {
      text: `Screenshot saved as ${file} in case ${captured.record.caseName} (${captured.raster.width}×${captured.raster.height} CSS px); ${masked} region(s) masked solid and ${hidden} sensitive value(s) hidden before you saw it. Import it with add_guide_image.`,
      images: [{ data: (await encodePng(captured.raster)).toString("base64"), mimeType: "image/png" }],
    };
  }

  private async trackCase(tool: ToolDefinition<any>, input: Record<string, unknown>): Promise<ToolResult> {
    const result = await tool.handler(input);

    if (result.isError) {
      return result;
    }

    this.openCase = tool.name === "browser_open" ? String(input.case) : null;

    return result;
  }

  // Fails closed: without the mask boxes or the file's bytes, nothing is shown or recorded.
  private async capture(file: string, fullPage: boolean, skipEmptyPasswords = false): Promise<Captured> {
    if (!this.owner || !this.client || !this.screenshotTool || !this.evaluateTool) {
      return { problem: "Browser screenshots and browser_evaluate are required." };
    }

    if (!this.openCase) {
      return { problem: "Open a browser case first." };
    }

    const boxes = await this.evaluateTool.handler({ function: maskBoxesScript(this.selectors, skipEmptyPasswords) });
    const located = boxes.isError ? null : evaluatedObject(boxes.text);

    if (!located || typeof located.error === "string") {
      return { problem: `Could not locate the masked fields${located?.error ? ": " + located.error : ""}; screenshot refused.` };
    }

    const sensitive = await this.locateSensitive();

    if ("problem" in sensitive) {
      return sensitive;
    }

    const shot = await this.screenshotTool.handler({ type: "png", scale: "css", filename: file, ...(fullPage ? { fullPage: true } : {}) });

    if (shot.isError) {
      return { problem: shot.text };
    }

    return this.maskedFile(file, fullPage, located, sensitive.located);
  }

  private async namesOnPage(): Promise<{ found: string[] } | { problem: string }> {
    if (!this.types.includes("real-names")) {
      return { found: [] };
    }

    const answer = await this.evaluateTool!.handler({ function: NAME_RUNS_SCRIPT });
    const located = answer.isError ? null : evaluatedObject(answer.text);

    if (!Array.isArray(located?.runs)) {
      return { problem: `Could not check the page for names${typeof located?.error === "string" ? ": " + located.error : ""}; screenshot refused.` };
    }

    return { found: namesIn(located.runs.map(String), await loadNameLists()) };
  }

  private async locateSensitive(): Promise<{ located: Record<string, unknown> } | { problem: string }> {
    if ("problem" in this.vaultRules) {
      return { problem: `Could not load the sensitive data rules: ${this.vaultRules.problem}; screenshot refused.` };
    }

    const names = await this.namesOnPage();

    if ("problem" in names) {
      return names;
    }

    const answer = await this.evaluateTool!.handler({ function: sensitiveBoxesScript(this.types, names.found, this.vaultRules.rules) });
    const located = answer.isError ? null : evaluatedObject(answer.text);

    if (!located || typeof located.error === "string") {
      return { problem: `Could not check the page for sensitive data${located?.error ? ": " + located.error : ""}; screenshot refused.` };
    }

    return { located };
  }

  private async maskedFile(file: string, fullPage: boolean, located: Record<string, unknown>, sensitive: Record<string, unknown>): Promise<Captured> {
    const caseName = this.openCase!;
    const answer = await this.client!.browserImage(this.owner!, caseName, file);

    if (!answer.ok) {
      return { problem: answer.message };
    }

    const bytes = Buffer.from(answer.value.base64, "base64");

    const raster = await tryDecodePng(bytes);

    if (!raster) {
      return { problem: "The screenshot is not a readable PNG." };
    }

    const masks = maskBoxes(located, fullPage, raster.width, raster.height);
    const hidden = maskBoxes(sensitive, fullPage, raster.width, raster.height);
    const record = { caseName, file, rawSha256: sha256(bytes), width: raster.width, height: raster.height, masks, hidden };

    this.hideIn(raster, record);
    this.records.set(caseName + "/" + file, record);

    return { record, raster, page: typeof located.page === "string" ? located.page : null };
  }

  // Solid blur for the sensitive values first, then the solid masks; every path that shows or derives pixels goes through here.
  private hideIn(raster: Raster, record: CaptureRecord): void {
    record.hidden.forEach((box) => applySolidBlur(raster, box));
    record.masks.forEach((box) => applyRegion(raster, { ...box, style: "solid" }));
  }
}

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const failure = (text: string): ToolResult => ({ text, isError: true });
