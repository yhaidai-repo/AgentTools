import type { z } from "zod";
import type { ActionContext } from "./ActionContext";
import type { ActionDeclares } from "./ActionDeclares";
import type { ActionEffect } from "./ActionEffect";
import type { ActionRunForm } from "./ActionRunForm";
import type { Outcome } from "./Outcome";

// One user action with a contract: a stable name, a description and a validated input. The web's actions and the MCP
// server run it, so each change or read happens in one place. Expected failures come back as Outcome errors.
export interface Action<I, O> {
  name: string;
  description: string;
  input: z.ZodType<I>;
  /** The description and input a run's agent gets in place of the two above; left out when a run's call is the same. */
  inRun?: ActionRunForm<I>;
  /** The description and input as one session offers it, when they depend on what the session was granted (the SQL
   *  connections it may name); undefined where the published two apply. */
  sessionForm?(context: ActionContext): ActionRunForm<I> | undefined;
  /** What the command does to PowerLoom; a plain write when left out (see ActionEffect). */
  effect?: ActionEffect;
  /** A person says yes before it runs; not needed when left out. */
  needsPersonYes?: boolean;
  /** A person says yes before a call no agent run makes (a chat's); a run's call follows the action's own run rules. */
  needsPersonYesOutsideRuns?: boolean;
  /** What a user action's script may reach; the built-ins, which run inside PowerLoom, leave it out. */
  declares?: ActionDeclares;
  /** A user action's build key, the hash of its folder's files: a person's yes holds for that code only. Built-ins have none. */
  buildKey?: string;
  /** The action takes its person's yes itself (`ActionContext.takePersonsYes`), once what it runs has started; any other
   *  action's yes is taken just before it runs. */
  takesPersonsYes?: boolean;
  /** The answer's `images` (ActionImage[]) are shown to an agent as images, and left out of the answer's text. */
  showsImages?: boolean;
  /** The answer is the content itself (a file, a command's output), so an agent's adapter must not rewrite words in it. */
  verbatim?: boolean;
  /** Rebuilds what an earlier call left in memory when a continued run goes through its conversation again: the action
   *  doesn't run. `output` is the answer's text as the conversation kept it; a recorded read's ends with its source id. */
  restore?(context: ActionContext, input: I, output: string): void;
  /** A continued run whose earlier draft wasn't saved runs the action again with the earlier inputs, to rebuild what
   *  the run keeps in memory; only for an action whose repeat writes nothing twice. */
  replayOnResume?: boolean;
  run(context: ActionContext, input: I): Promise<Outcome<O>>;
}
