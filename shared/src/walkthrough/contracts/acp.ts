// The Agent Client Protocol: the config files that name the agents, and what an agent writes to its stdout.
import { z } from "zod";

import { integerSchema, nonEmptyStringSchema } from "./json.ts";

const envSchema = z.record(z.string(), z.string());

const acpServerSchema = z.looseObject({
  command: nonEmptyStringSchema,
  args: z.array(z.string()).optional(),
  env: envSchema.optional()
});

/**
 * `~/.jetbrains/acp.json`, the file JetBrains' AI Assistant reads its custom agents from; both hosts read the same
 * file, so an agent is configured once. Keys other than `agent_servers` belong to the IDE and are ignored.
 */
export const acpConfigSchema = z.looseObject({
  agent_servers: z.record(z.string(), acpServerSchema)
});

/** `JetBrains/acp-agents/installed.json`: the registry agents AI Assistant and Air have installed. */
export const acpInstalledSchema = z.looseObject({
  agents: z.record(
    z.string(),
    z.looseObject({
      agent: z.looseObject({
        id: nonEmptyStringSchema,
        name: nonEmptyStringSchema,
        version: nonEmptyStringSchema
      })
    })
  ),
  disabledAgents: z.array(z.string()).optional()
});

export const acpPackageSchema = z.looseObject({
  package: nonEmptyStringSchema,
  args: z.array(z.string()).optional(),
  env: envSchema.optional()
});

/** `JetBrains/acp-agents/registry.json`: how each registry agent is started. */
export const acpRegistrySchema = z.looseObject({
  agents: z.array(
    z.looseObject({
      id: nonEmptyStringSchema,
      distribution: z.looseObject({
        npx: acpPackageSchema.optional(),
        uvx: acpPackageSchema.optional()
      })
    })
  )
});

const jsonRpcSchema = z.literal("2.0");
const rpcIdSchema = z.union([integerSchema, z.string()]);

export const acpResultSchema = z.looseObject({
  protocolVersion: integerSchema.optional(),
  sessionId: nonEmptyStringSchema.optional(),
  stopReason: z.enum(["end_turn", "max_tokens", "max_turn_requests", "refusal", "cancelled"]).optional(),
  agentCapabilities: z
    .looseObject({
      loadSession: z.boolean().optional()
    })
    .optional(),
  authMethods: z
    .array(
      z.looseObject({
        id: z.string(),
        name: z.string().optional()
      })
    )
    .optional()
});

/** A response to a request the client made: a result or an error, not both. */
export const acpResponseSchema = z
  .looseObject({
    jsonrpc: jsonRpcSchema,
    id: rpcIdSchema,
    result: acpResultSchema.nullable().optional(),
    error: z
      .looseObject({
        code: integerSchema,
        message: z.string()
      })
      .optional()
  })
  .refine(
    ({ result, error }) => (result === undefined) !== (error === undefined),
    "Invalid input: expected either result or error"
  );

export const acpNotificationSchema = z
  .looseObject({
    jsonrpc: jsonRpcSchema,
    method: z.string(),
    params: z
      .looseObject({
        sessionId: z.string().optional(),
        update: z
          .looseObject({
            sessionUpdate: z.string(),
            content: z
              .looseObject({
                type: z.string().optional(),
                text: z.string().optional()
              })
              .optional()
          })
          .optional()
      })
      .optional()
  })
  .refine(message => message["id"] === undefined, "Invalid input: a notification has no id");

/** A request the agent makes of the client. */
export const acpRequestSchema = z.looseObject({
  jsonrpc: jsonRpcSchema,
  id: rpcIdSchema,
  method: z.string(),
  params: z.looseObject({}).optional()
});

/** One newline-delimited JSON-RPC 2.0 message from an agent: exactly one of the three kinds. */
export const acpMessageSchema = z.xor([acpResponseSchema, acpNotificationSchema, acpRequestSchema]);
