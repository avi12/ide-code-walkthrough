import { z } from "zod";

/** The operating system's names for the failures that are told apart, as Node passes them on. */
export const SystemErrorCode = {
  NOT_FOUND: "ENOENT",
  EXISTS: "EEXIST",
  NOT_PERMITTED: "EPERM",
  BUSY: "EBUSY"
} as const;

const systemErrorSchema = z.object({ code: z.string() });

/** The system's name for what went wrong; undefined for a failure that was not the system's. */
export function systemErrorCode(error: unknown) {
  return systemErrorSchema.safeParse(error).data?.code;
}

/** Whether it failed because there is no such file or program. */
export function isNotFound(error: unknown) {
  return systemErrorCode(error) === SystemErrorCode.NOT_FOUND;
}
