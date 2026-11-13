import type { ToolParameter } from "@powerloom/core";
import { z } from "zod";

type Schema = z.core.JSONSchema._JSONSchema;

/** A tool's inputs as the Tools tab lists them: name, JSON type, required or not, and the input's description. */
export function parametersOf(input: z.ZodRawShape): ToolParameter[] {
  const schema = objectSchemaOf(input);
  const required = new Set(schema.required ?? []);

  return Object.entries(schema.properties ?? {}).map(([name, property]) => ({ name, type: typeOf(property), required: required.has(name), description: descriptionOf(property) }));
}

// The parameters only describe a tool on the Tools tab: an input zod can't put in JSON Schema leaves the list empty
// rather than stopping the run that records its tools.
function objectSchemaOf(input: z.ZodRawShape): z.core.JSONSchema.JSONSchema {
  try {
    return z.toJSONSchema(z.object(input), { io: "input", unrepresentable: "any" });
  } catch {
    return {};
  }
}

function typeOf(schema: Schema): string {
  if (typeof schema === "boolean") {
    return "any";
  }

  if (schema.enum) {
    return schema.enum.map((value) => JSON.stringify(value)).join(" | ");
  }

  if (schema.anyOf ?? schema.oneOf) {
    return unionOf([...(schema.anyOf ?? []), ...(schema.oneOf ?? [])]);
  }

  if (schema.type === "array") {
    return `${itemTypeOf(schema.items)}[]`;
  }

  return [schema.type ?? "any"].flat().filter((type) => type !== "null").join(" | ");
}

function unionOf(schemas: Schema[]): string {
  return [...new Set(schemas.map(typeOf).filter((type) => type !== "null" && type !== ""))].join(" | ");
}

function itemTypeOf(items: Schema | Schema[] | undefined): string {
  const type = Array.isArray(items) ? unionOf(items) : typeOf(items ?? true);

  return type.includes(" | ") ? `(${type})` : type;
}

function descriptionOf(schema: Schema): string {
  return typeof schema === "boolean" ? "" : (schema.description ?? "");
}
