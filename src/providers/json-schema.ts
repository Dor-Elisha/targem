import { z } from "zod";

/** A plain JSON schema for a Zod type, without the limits Zod adds to every integer. */
export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const result: Record<string, unknown> = z.toJSONSchema(schema, {
    override: ({ jsonSchema }) => {
      if (jsonSchema.minimum === Number.MIN_SAFE_INTEGER) delete jsonSchema.minimum;
      if (jsonSchema.maximum === Number.MAX_SAFE_INTEGER) delete jsonSchema.maximum;
    },
  });
  delete result.$schema;
  return result;
}

/** Arguments arrive as text. Text that is not JSON is passed on as it is, and the tool then rejects it. */
export function parseArguments(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
