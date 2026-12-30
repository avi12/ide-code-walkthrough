// What one version of the host leaves to the next under a development server. Other code wrote it than reads it, so each
// part is checked, and left out when it does not fit.
import { z } from "zod";

import { agentIdSchema } from "@/shared/src/agent-contract.ts";
import type { PadeChanges } from "@/shared/src/host/pade/pade-changes.ts";
import { PadeLinkKind } from "@/shared/src/node/pade/types.ts";
import { decodeSwapState, keptRunSchema } from "@/shared/src/session/index.ts";

type KnownPade = ReturnType<PadeChanges["known"]>;

const knownPadeShape = z.object({
  link: z.looseObject({ kind: z.enum(PadeLinkKind) }).optional(),
  isOwnChoice: z.boolean()
});

/** What was found on this machine, which the next version shows while it looks again. */
const foundSchema = z.object({
  agent: agentIdSchema.optional(),
  offeredAgents: z.array(agentIdSchema).readonly(),
  pade: z.custom<KnownPade>(value => knownPadeShape.safeParse(value).success)
});

/** The chat on screen, the answer still coming, and what was found. */
export const handOverSchema = z.object({
  chat: z.unknown().transform(decodeSwapState),
  run: keptRunSchema.optional().catch(undefined),
  found: foundSchema.optional().catch(undefined)
});
