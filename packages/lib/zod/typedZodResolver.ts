import { zodResolver } from "@hookform/resolvers/zod";
import type { FieldValues, Resolver } from "react-hook-form";
import type { z } from "zod";

/**
 * @hookform/resolvers v5 types the resolver from the schema's input/output, which no longer lines up with
 * the hand-written form value types used across the app. The form type is the contract here, so it is
 * taken from the call site instead of from the schema.
 */
export function typedZodResolver<TFieldValues extends FieldValues>(
  schema: z.ZodType<unknown, unknown>
): Resolver<TFieldValues> {
  return zodResolver(schema as z.ZodType<FieldValues, FieldValues>) as unknown as Resolver<TFieldValues>;
}
