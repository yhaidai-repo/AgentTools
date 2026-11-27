import type { z } from "zod";
import type { ActionContext } from "../models/ActionContext";
import type { ActionRunForm } from "../models/ActionRunForm";
import { grantedConnectionInput } from "./grantedConnectionInput";

/** A SQL reader's form in a session with a grant: its published description, with the connection kept to the granted ones. */
export function grantedSqlForm<I>(context: ActionContext, description: string, inputWith: (connection: z.ZodType<string>) => z.ZodType<I>): ActionRunForm<I> | undefined {
  return context.sql ? { description, input: inputWith(grantedConnectionInput(context.sql.connections)) } : undefined;
}
