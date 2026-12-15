// The public ACP registry's format: https://github.com/agentclientprotocol/registry/blob/main/FORMAT.md
import { z } from "zod";

import { createGuard } from "@/shared/src/guard.ts";

const name = z.string().min(1);
const launch = {
  args: z.array(z.string()).optional(),
  env: z.record(z.string(), z.string()).optional()
};
const packageTarget = z.object({
  package: name,
  ...launch
});
const binaryTarget = z.object({
  archive: z.url({ protocol: /^https$/ }),
  cmd: name,
  sha256: z.string().optional(),
  ...launch
});
const registryAgent = z.object({
  /** Also names the folder a binary is unpacked into. */
  id: z.string().regex(/^[a-z0-9][a-z0-9._-]*$/i),
  name,
  version: z.string().regex(/^[a-z0-9][a-z0-9.+_-]*$/i),
  description: z.string().optional(),
  license: z.string().optional(),
  /** The agent's landing page, and its source; either may be null. */
  website: z
    .url({ protocol: /^https?$/ })
    .nullish()
    .catch(undefined),
  repository: z
    .url({ protocol: /^https?$/ })
    .nullish()
    .catch(undefined),
  icon: z.string().optional(),
  distribution: z.object({
    npx: packageTarget.optional(),
    uvx: packageTarget.optional(),
    binary: z.record(z.string(), binaryTarget).optional()
  })
});

export type RegistryAgent = z.infer<typeof registryAgent>;
export type BinaryTarget = z.infer<typeof binaryTarget>;

export const isRegistryAgent = createGuard(registryAgent);
export const isRegistryFile = createGuard(z.object({ agents: z.array(z.unknown()) }));
