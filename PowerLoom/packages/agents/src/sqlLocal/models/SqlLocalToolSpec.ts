import type { z } from "zod";
import type { OutsideToolResult } from "../../models/OutsideToolResult";
import type { SqlLocalEnvironment } from "./SqlLocalEnvironment";

export interface SqlLocalToolSpec<TInput extends z.ZodRawShape> {
  name: string;
  description: string;
  input: TInput;
  /** Carries the destructive annotation: MCP clients gate the call on it. */
  destructive?: boolean;
  /** Carries the read-only annotation. */
  readOnly?: boolean;
  /** The instance the call is about, which becomes the data access log's resource. */
  instance?: (input: z.infer<z.ZodObject<TInput>>) => string;
  /** The request as logged; never contains a password. */
  request: (input: z.infer<z.ZodObject<TInput>>, env: SqlLocalEnvironment) => string;
  handler: (input: z.infer<z.ZodObject<TInput>>, env: SqlLocalEnvironment) => Promise<OutsideToolResult>;
}
