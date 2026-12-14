// The pieces the wire contracts share.
import { z } from "zod";

/** A whole number of any size, as JSON Schema's `integer`. */
export const integerSchema = z.number().refine(Number.isInteger, "Invalid input: expected integer");

export const nonEmptyStringSchema = z.string().min(1);
