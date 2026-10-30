import { z } from "zod";
import { MAX_CAPTION, MAX_STEPS, MAX_TYPED } from "./timing";

const text = (max: number) => z.string().trim().min(1).max(max);
const caption = text(MAX_CAPTION).optional().describe(`Shown in a band at the bottom while the step runs; at most ${MAX_CAPTION} characters`);

// A target by what a reader sees, never by coordinates or snapshot refs: the renderer resolves it to exactly one element.
export const scenarioTargetSchema = z.union([
  z.object({ role: z.string().regex(/^[a-z]+$/).describe("ARIA role: button, link, tab, textbox, checkbox, combobox, menuitem, row, heading…"), name: text(120).describe("Accessible name, e.g. the button's text") }).strict(),
  z.object({ label: text(120).describe("The visible label of a form field") }).strict(),
  z.object({ text: text(120).describe("Visible text of the element") }).strict(),
]);

export const scenarioStepSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("navigate"), url: z.string().url(), caption }),
  z.object({ action: z.literal("click"), target: scenarioTargetSchema, caption }),
  z.object({ action: z.literal("type"), target: scenarioTargetSchema, text: text(MAX_TYPED).describe("Demonstration text, never a secret"), submit: z.boolean().default(false), caption }),
  z.object({ action: z.literal("select"), target: scenarioTargetSchema, value: text(120), caption }),
  z.object({ action: z.literal("press"), key: z.enum(["Enter", "Escape", "Tab", "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Space"]), caption }),
  z.object({ action: z.literal("wait"), text: text(120).describe("Text that appears when the previous action finished") }),
  z.object({ action: z.literal("highlight"), target: scenarioTargetSchema, caption }),
  z.object({ action: z.literal("caption"), text: text(MAX_CAPTION) }),
]);

export const scenarioSchema = z.object({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/).describe("Saved as images/<name>.gif and images/<name>-result.png"),
  title: text(120),
  startUrl: z.string().url().describe("The page the GIF opens on, inside the task's allowed origins"),
  steps: z.array(scenarioStepSchema).min(1).max(MAX_STEPS),
  endState: z.object({
    path: z.string().regex(/^\//).optional().describe("The final page's path, e.g. /settings"),
    visibleText: z.array(text(120)).min(1).max(5).describe("Texts that must be visible in the final frame, e.g. the success message"),
  }),
});

export type ScenarioTarget = z.infer<typeof scenarioTargetSchema>;
export type ScenarioStep = z.infer<typeof scenarioStepSchema>;
export type Scenario = z.infer<typeof scenarioSchema>;
